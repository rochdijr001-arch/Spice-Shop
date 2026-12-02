-- =====================================================================
--  Spice Shop — migration 006 : outils du propriétaire
--
--  À exécuter APRÈS 001 à 005 : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime aucune donnée.
--
--   * shop_settings.logo_url / setup_done : logo des reçus et assistant
--     de première installation (déjà « fait » si des produits existent).
--   * customer_payments : remboursements des crédits clients, avec
--     record_customer_payment() et cancel_customer_payment().
--   * cash_closings : clôtures de caisse (une par jour), calculées par
--     cash_closing_summary() et enregistrées par save_cash_closing().
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Boutique : logo et assistant de démarrage
-- ---------------------------------------------------------------------

alter table public.shop_settings add column if not exists logo_url   text;
alter table public.shop_settings add column if not exists setup_done boolean not null default false;

-- Une boutique qui a déjà des produits n'a pas besoin de l'assistant.
update public.shop_settings set setup_done = true
where not setup_done and exists (select 1 from public.products);

-- ---------------------------------------------------------------------
-- 2. Paiements des crédits clients
-- ---------------------------------------------------------------------

create table if not exists public.customer_payments (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers (id) on delete cascade,
  amount        numeric(12,3) not null check (amount > 0),
  method        text not null default 'cash' check (method in ('cash', 'card')),
  note          text,
  paid_at       timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  cancelled_at  timestamptz
);
create index if not exists customer_payments_customer_idx on public.customer_payments (customer_id, paid_at desc);
create index if not exists customer_payments_date_idx on public.customer_payments (paid_at desc);

alter table public.customer_payments enable row level security;
drop policy if exists customer_payments_select on public.customer_payments;
create policy customer_payments_select on public.customer_payments for select to authenticated
  using ((select public.is_owner()));
revoke all on public.customer_payments from anon;
revoke insert, update, delete, truncate on public.customer_payments from authenticated;
grant select on public.customer_payments to authenticated;

-- Paiement reçu : diminue la dette du client (jamais en dessous de zéro).
create or replace function public.record_customer_payment(
  p_customer_id  uuid,
  p_amount       numeric,
  p_method       text default 'cash',
  p_note         text default null
)
returns public.customer_payments
language plpgsql security definer set search_path = public
as $$
declare
  v_customer public.customers%rowtype;
  v_payment  public.customer_payments%rowtype;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_method not in ('cash', 'card') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  if round(p_amount, 3) > v_customer.credit_balance then
    raise exception 'PAYMENT_TOO_HIGH: %', v_customer.credit_balance;
  end if;

  insert into public.customer_payments (customer_id, amount, method, note)
  values (p_customer_id, round(p_amount, 3), p_method, nullif(btrim(p_note), ''))
  returning * into v_payment;

  update public.customers set credit_balance = credit_balance - v_payment.amount where id = p_customer_id;
  return v_payment;
end;
$$;

-- Annulation d'un paiement (bouton « Annuler ») : la dette revient.
create or replace function public.cancel_customer_payment(p_payment_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_payment public.customer_payments%rowtype;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_payment from public.customer_payments where id = p_payment_id for update;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND';
  end if;
  if v_payment.cancelled_at is not null then
    return;
  end if;
  update public.customer_payments set cancelled_at = now() where id = p_payment_id;
  update public.customers set credit_balance = credit_balance + v_payment.amount where id = v_payment.customer_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Clôture de caisse
-- ---------------------------------------------------------------------

create table if not exists public.cash_closings (
  id                  uuid primary key default gen_random_uuid(),
  day                 date not null unique,
  orders              integer not null default 0,
  revenue             numeric(12,3) not null default 0,
  cash_sales          numeric(12,3) not null default 0,
  card_sales          numeric(12,3) not null default 0,
  credit_sales        numeric(12,3) not null default 0,
  cash_payments       numeric(12,3) not null default 0, -- crédits remboursés en espèces
  card_payments       numeric(12,3) not null default 0,
  opening_float       numeric(12,3) not null default 0 check (opening_float >= 0), -- fond de caisse
  cash_out            numeric(12,3) not null default 0 check (cash_out >= 0),      -- sorties d'espèces
  expected_cash       numeric(12,3) not null,
  counted_cash        numeric(12,3) not null check (counted_cash >= 0),
  difference          numeric(12,3) not null,
  note                text,
  closed_by           uuid references public.profiles (id) on delete set null default auth.uid(),
  closed_at           timestamptz not null default now()
);
create index if not exists cash_closings_day_idx on public.cash_closings (day desc);

alter table public.cash_closings enable row level security;
drop policy if exists cash_closings_select on public.cash_closings;
create policy cash_closings_select on public.cash_closings for select to authenticated
  using ((select public.is_owner()));
revoke all on public.cash_closings from anon;
revoke insert, update, delete, truncate on public.cash_closings from authenticated;
grant select on public.cash_closings to authenticated;

-- Totaux d'une journée (heure de Tunis), ventes validées uniquement.
create or replace function public.cash_closing_summary(p_day date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_start  timestamptz := p_day::timestamp at time zone 'Africa/Tunis';
  v_end    timestamptz := (p_day + 1)::timestamp at time zone 'Africa/Tunis';
  v_result jsonb;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'day',           p_day,
    'orders',        count(*),
    'revenue',       coalesce(sum(s.total), 0),
    'cash_sales',    coalesce(sum(s.total) filter (where s.payment_method = 'cash'), 0),
    'card_sales',    coalesce(sum(s.total) filter (where s.payment_method = 'card'), 0),
    'credit_sales',  coalesce(sum(s.total) filter (where s.payment_method = 'credit'), 0),
    'cash_payments', (select coalesce(sum(amount), 0) from public.customer_payments
                      where method = 'cash' and cancelled_at is null and paid_at >= v_start and paid_at < v_end),
    'card_payments', (select coalesce(sum(amount), 0) from public.customer_payments
                      where method = 'card' and cancelled_at is null and paid_at >= v_start and paid_at < v_end),
    'cancelled',     (select count(*) from public.sales x
                      where x.status <> 'completed' and x.sale_date >= v_start and x.sale_date < v_end)
  )
  into v_result
  from public.sales s
  where s.status = 'completed' and s.sale_date >= v_start and s.sale_date < v_end;
  return v_result;
end;
$$;

-- Enregistre (ou corrige) la clôture du jour. Le montant attendu est recalculé ici.
create or replace function public.save_cash_closing(
  p_day            date,
  p_opening_float  numeric,
  p_cash_out       numeric,
  p_counted_cash   numeric,
  p_note           text default null
)
returns public.cash_closings
language plpgsql security definer set search_path = public
as $$
declare
  v_sum      jsonb;
  v_expected numeric;
  v_row      public.cash_closings%rowtype;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if coalesce(p_opening_float, 0) < 0 or coalesce(p_cash_out, 0) < 0 or p_counted_cash is null or p_counted_cash < 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  v_sum := public.cash_closing_summary(p_day);
  v_expected := round(coalesce(p_opening_float, 0) + (v_sum ->> 'cash_sales')::numeric
                      + (v_sum ->> 'cash_payments')::numeric - coalesce(p_cash_out, 0), 3);

  insert into public.cash_closings (day, orders, revenue, cash_sales, card_sales, credit_sales,
                                    cash_payments, card_payments, opening_float, cash_out,
                                    expected_cash, counted_cash, difference, note, closed_by, closed_at)
  values (p_day, (v_sum ->> 'orders')::integer, (v_sum ->> 'revenue')::numeric,
          (v_sum ->> 'cash_sales')::numeric, (v_sum ->> 'card_sales')::numeric, (v_sum ->> 'credit_sales')::numeric,
          (v_sum ->> 'cash_payments')::numeric, (v_sum ->> 'card_payments')::numeric,
          round(coalesce(p_opening_float, 0), 3), round(coalesce(p_cash_out, 0), 3),
          v_expected, round(p_counted_cash, 3), round(p_counted_cash, 3) - v_expected,
          nullif(btrim(p_note), ''), auth.uid(), now())
  on conflict (day) do update set
    orders = excluded.orders, revenue = excluded.revenue, cash_sales = excluded.cash_sales,
    card_sales = excluded.card_sales, credit_sales = excluded.credit_sales,
    cash_payments = excluded.cash_payments, card_payments = excluded.card_payments,
    opening_float = excluded.opening_float, cash_out = excluded.cash_out,
    expected_cash = excluded.expected_cash, counted_cash = excluded.counted_cash,
    difference = excluded.difference, note = excluded.note,
    closed_by = excluded.closed_by, closed_at = excluded.closed_at
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Droits d'exécution
-- ---------------------------------------------------------------------

revoke execute on function public.record_customer_payment(uuid, numeric, text, text) from public, anon;
revoke execute on function public.cancel_customer_payment(uuid) from public, anon;
revoke execute on function public.cash_closing_summary(date) from public, anon;
revoke execute on function public.save_cash_closing(date, numeric, numeric, numeric, text) from public, anon;
grant execute on function public.record_customer_payment(uuid, numeric, text, text) to authenticated;
grant execute on function public.cancel_customer_payment(uuid) to authenticated;
grant execute on function public.cash_closing_summary(date) to authenticated;
grant execute on function public.save_cash_closing(date, numeric, numeric, numeric, text) to authenticated;

commit;

notify pgrst, 'reload schema';
