-- =====================================================================
--  Spice Shop — schéma complet (Supabase / PostgreSQL 15+)
--
--  Utilisation : Supabase > SQL Editor > New query > coller TOUT ce
--  fichier > Run. Le script est transactionnel (tout ou rien) et peut
--  être relancé sans casser les données existantes.
--
--  Conventions
--   * Poids et stock : grammes (integer).
--   * Prix : DT par kg, numeric(12,3) (3 décimales = millimes).
--   * Chiffre d'affaires, coût des marchandises et marge brute sont
--     stockés séparément sur chaque vente.
--   * Rôles : owner (accès complet) / cashier (vend, lit le stock,
--     ne voit ni les coûts ni les marges). Le premier utilisateur
--     inscrit devient owner.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'cashier' check (role in ('owner', 'cashier')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.categories (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  name_fr     text not null,
  name_ar     text not null default '',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.products (
  id                      uuid primary key default gen_random_uuid(),
  name_fr                 text not null unique,
  name_ar                 text not null default '',
  category_id             bigint references public.categories (id) on delete set null,
  sold_by                 text not null default 'weight' check (sold_by in ('weight', 'unit')),
  unit_grams              integer check (unit_grams is null or unit_grams > 0), -- poids d'une unité (sachet, pot)
  stock_grams             integer not null default 0 check (stock_grams >= 0),
  min_stock_grams         integer not null default 0 check (min_stock_grams >= 0),
  cost_per_kg             numeric(12,3) not null default 0 check (cost_per_kg >= 0),
  retail_price_per_kg     numeric(12,3) not null default 0 check (retail_price_per_kg >= 0),
  wholesale_price_per_kg  numeric(12,3) not null default 0 check (wholesale_price_per_kg >= 0),
  expiry_date             date,
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint products_unit_grams_required check (sold_by = 'weight' or unit_grams is not null)
);
create index if not exists products_category_idx on public.products (category_id);

create table if not exists public.blends (
  id                      uuid primary key default gen_random_uuid(),
  name_fr                 text not null unique,
  name_ar                 text not null default '',
  retail_price_per_kg     numeric(12,3) not null default 0 check (retail_price_per_kg >= 0),
  wholesale_price_per_kg  numeric(12,3) not null default 0 check (wholesale_price_per_kg >= 0),
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- Recette : grammes de chaque ingrédient pour 1 kg de mélange.
create table if not exists public.blend_ingredients (
  blend_id      uuid not null references public.blends (id) on delete cascade,
  product_id    uuid not null references public.products (id) on delete restrict,
  grams_per_kg  integer not null check (grams_per_kg > 0 and grams_per_kg <= 1000),
  primary key (blend_id, product_id)
);
create index if not exists blend_ingredients_product_idx on public.blend_ingredients (product_id);

create table if not exists public.customers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  phone           text,
  is_wholesale    boolean not null default false,
  credit_balance  numeric(12,3) not null default 0, -- ce que le client doit à la boutique
  notes           text,
  created_at      timestamptz not null default now()
);
create unique index if not exists customers_name_key on public.customers (lower(name));

create table if not exists public.sales (
  id                 uuid primary key default gen_random_uuid(),
  sale_number        bigint generated always as identity unique,
  sale_date          timestamptz not null default now(),
  price_type         text not null check (price_type in ('retail', 'wholesale')),
  subtotal           numeric(12,3) not null check (subtotal >= 0),
  discount           numeric(12,3) not null default 0 check (discount >= 0),
  total              numeric(12,3) not null check (total >= 0),
  cost_of_goods      numeric(12,3) not null default 0,
  gross_profit       numeric(12,3) not null default 0,
  payment_method     text not null check (payment_method in ('cash', 'card', 'credit')),
  customer_id        uuid references public.customers (id) on delete set null,
  status             text not null default 'completed' check (status in ('completed', 'returned', 'cancelled')),
  cashier_id         uuid references public.profiles (id) on delete set null default auth.uid(),
  note               text,
  status_changed_at  timestamptz,
  status_changed_by  uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  constraint sales_discount_le_subtotal check (discount <= subtotal),
  constraint sales_total_consistent check (total = subtotal - discount)
);
create index if not exists sales_date_idx on public.sales (sale_date desc);
create index if not exists sales_customer_idx on public.sales (customer_id);

create table if not exists public.sale_items (
  id          bigint generated always as identity primary key,
  sale_id     uuid not null references public.sales (id) on delete cascade,
  product_id  uuid references public.products (id) on delete restrict,
  blend_id    uuid references public.blends (id) on delete restrict,
  name_fr     text not null,              -- copie du nom au moment de la vente (reçus)
  name_ar     text not null default '',
  grams       integer not null check (grams > 0),     -- grammes vendus (toujours renseigné)
  units       integer check (units is null or units > 0), -- renseigné si vente à l'unité
  unit_price  numeric(12,3) not null,     -- DT/kg (au poids) ou DT/unité (à l'unité)
  line_total  numeric(12,3) not null,
  line_cost   numeric(12,3) not null default 0,
  constraint sale_items_one_ref check ((product_id is null) <> (blend_id is null))
);
create index if not exists sale_items_sale_idx on public.sale_items (sale_id);
create index if not exists sale_items_product_idx on public.sale_items (product_id);
create index if not exists sale_items_blend_idx on public.sale_items (blend_id);

create table if not exists public.stock_movements (
  id             bigint generated always as identity primary key,
  product_id     uuid not null references public.products (id) on delete cascade,
  type           text not null check (type in ('in', 'out', 'sale', 'loss', 'adjustment', 'return')),
  grams          integer not null,         -- variation signée : + entrée, - sortie
  stock_after    integer not null,
  reason         text check (reason is null or reason in ('damaged', 'spilled', 'expired')),
  note           text,
  sale_id        uuid references public.sales (id) on delete set null,
  movement_date  timestamptz not null default now(),
  user_id        uuid references public.profiles (id) on delete set null default auth.uid()
);
create index if not exists stock_movements_product_idx on public.stock_movements (product_id, movement_date desc);
create index if not exists stock_movements_sale_idx on public.stock_movements (sale_id);

create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  expense_date  date not null default current_date,
  label         text not null,
  category      text,
  amount        numeric(12,3) not null check (amount >= 0),
  note          text,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (expense_date desc);

-- ---------------------------------------------------------------------
-- 2. Fonctions utilitaires, rôles et triggers
-- ---------------------------------------------------------------------

create or replace function public.current_user_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select role = 'owner' from public.profiles where id = auth.uid() and active), false)
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select role in ('owner', 'cashier') from public.profiles where id = auth.uid() and active), false)
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists blends_set_updated_at on public.blends;
create trigger blends_set_updated_at before update on public.blends
  for each row execute function public.set_updated_at();

-- Nouveau compte Supabase Auth -> profil. Le tout premier devient owner.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('spice_shop_first_owner'));
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    case when exists (select 1 from public.profiles where role = 'owner') then 'cashier' else 'owner' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Comptes créés avant ce script : on leur crée un profil, le plus ancien devient owner.
insert into public.profiles (id, full_name, role)
select u.id,
       coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(u.email, ''), '@', 1)),
       'cashier'
from auth.users u
on conflict (id) do nothing;

update public.profiles
set role = 'owner'
where id = (select p.id from public.profiles p join auth.users u on u.id = p.id order by u.created_at limit 1)
  and not exists (select 1 from public.profiles where role = 'owner');

-- Il doit toujours rester au moins un owner actif.
create or replace function public.profiles_keep_one_owner()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.role = 'owner' and old.active
     and (new.role <> 'owner' or not new.active)
     and not exists (select 1 from public.profiles where role = 'owner' and active and id <> old.id) then
    raise exception 'LAST_OWNER: il doit rester au moins un propriétaire actif';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_keep_one_owner on public.profiles;
create trigger profiles_keep_one_owner before update on public.profiles
  for each row execute function public.profiles_keep_one_owner();

-- ---------------------------------------------------------------------
-- 3. Fonctions métier (appelées par l'application via supabase.rpc)
-- ---------------------------------------------------------------------

-- complete_sale
--   p_items : [{ "product_id": uuid, "grams": 250 }
--              { "product_id": uuid, "units": 2 }      -- produit vendu à l'unité
--              { "blend_id": uuid,   "grams": 500 }]
--   Les prix et coûts sont lus en base (jamais envoyés par le client).
--   Valide le stock, enregistre vente + lignes, calcule coût et marge,
--   déduit les grammes exacts (un mélange déduit chaque ingrédient au
--   prorata de sa recette), journalise les mouvements. Une transaction.
create or replace function public.complete_sale(
  p_items           jsonb,
  p_price_type      text default 'retail',
  p_payment_method  text default 'cash',
  p_discount        numeric default 0,
  p_customer_id     uuid default null,
  p_customer_name   text default null,
  p_note            text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_item         jsonb;
  v_product      public.products%rowtype;
  v_blend        public.blends%rowtype;
  v_ing          record;
  v_need         record;
  v_grams        integer;
  v_units        integer;
  v_ing_grams    integer;
  v_price_kg     numeric;
  v_unit_price   numeric;
  v_line_total   numeric;
  v_line_cost    numeric;
  v_lines        jsonb := '[]'::jsonb;
  v_needs        jsonb := '{}'::jsonb;
  v_subtotal     numeric := 0;
  v_cogs         numeric := 0;
  v_discount     numeric;
  v_total        numeric;
  v_customer_id  uuid := p_customer_id;
  v_sale_id      uuid;
  v_sale_number  bigint;
begin
  if not public.is_staff() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_price_type not in ('retail', 'wholesale') then
    raise exception 'INVALID_PRICE_TYPE';
  end if;
  if p_payment_method not in ('cash', 'card', 'credit') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  -- Client : identifiant fourni, ou nom (retrouvé ou créé).
  if v_customer_id is null and nullif(btrim(p_customer_name), '') is not null then
    select id into v_customer_id from public.customers where lower(name) = lower(btrim(p_customer_name));
    if v_customer_id is null then
      insert into public.customers (name, is_wholesale)
      values (btrim(p_customer_name), p_price_type = 'wholesale')
      returning id into v_customer_id;
    end if;
  elsif v_customer_id is not null and not exists (select 1 from public.customers where id = v_customer_id) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if p_payment_method = 'credit' and v_customer_id is null then
    raise exception 'CUSTOMER_REQUIRED';
  end if;

  -- Verrouille tous les produits touchés (directement ou via un mélange), dans un ordre stable.
  perform 1
  from public.products p
  where p.id in (
    select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e where e ->> 'product_id' is not null
    union
    select bi.product_id from public.blend_ingredients bi
    where bi.blend_id in (select (e ->> 'blend_id')::uuid from jsonb_array_elements(p_items) e where e ->> 'blend_id' is not null)
  )
  order by p.id
  for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if (v_item ->> 'product_id') is not null and (v_item ->> 'blend_id') is not null then
      raise exception 'INVALID_ITEM: product_id et blend_id sont exclusifs';
    end if;

    if (v_item ->> 'product_id') is not null then
      select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid;
      if not found or not v_product.active then
        raise exception 'PRODUCT_NOT_FOUND: %', v_item ->> 'product_id';
      end if;

      v_price_kg := case when p_price_type = 'retail' then v_product.retail_price_per_kg else v_product.wholesale_price_per_kg end;

      if v_product.sold_by = 'unit' then
        v_units := nullif(v_item ->> 'units', '')::integer;
        if v_units is null or v_units <= 0 then
          raise exception 'INVALID_QUANTITY: %', v_product.name_fr;
        end if;
        v_grams      := v_units * v_product.unit_grams;
        v_unit_price := round(v_price_kg * v_product.unit_grams / 1000, 3);
        v_line_total := round(v_unit_price * v_units, 3);
      else
        v_units := null;
        v_grams := round(nullif(v_item ->> 'grams', '')::numeric)::integer;
        if v_grams is null or v_grams <= 0 then
          raise exception 'INVALID_QUANTITY: %', v_product.name_fr;
        end if;
        v_unit_price := v_price_kg;
        v_line_total := round(v_grams * v_price_kg / 1000, 3);
      end if;

      v_line_cost := round(v_grams * v_product.cost_per_kg / 1000, 3);
      v_needs := jsonb_set(v_needs, array[v_product.id::text],
                           to_jsonb(coalesce((v_needs ->> v_product.id::text)::integer, 0) + v_grams));
      v_lines := v_lines || jsonb_build_object(
        'product_id', v_product.id, 'blend_id', null,
        'name_fr', v_product.name_fr, 'name_ar', v_product.name_ar,
        'grams', v_grams, 'units', v_units, 'unit_price', v_unit_price,
        'line_total', v_line_total, 'line_cost', v_line_cost);

    elsif (v_item ->> 'blend_id') is not null then
      select * into v_blend from public.blends where id = (v_item ->> 'blend_id')::uuid;
      if not found or not v_blend.active then
        raise exception 'BLEND_NOT_FOUND: %', v_item ->> 'blend_id';
      end if;

      v_grams := round(nullif(v_item ->> 'grams', '')::numeric)::integer;
      if v_grams is null or v_grams <= 0 then
        raise exception 'INVALID_QUANTITY: %', v_blend.name_fr;
      end if;
      v_price_kg   := case when p_price_type = 'retail' then v_blend.retail_price_per_kg else v_blend.wholesale_price_per_kg end;
      v_line_total := round(v_grams * v_price_kg / 1000, 3);
      v_line_cost  := 0;

      if not exists (select 1 from public.blend_ingredients where blend_id = v_blend.id) then
        raise exception 'BLEND_EMPTY: %', v_blend.name_fr;
      end if;

      for v_ing in
        select bi.product_id, bi.grams_per_kg, p.cost_per_kg, p.active, p.name_fr
        from public.blend_ingredients bi join public.products p on p.id = bi.product_id
        where bi.blend_id = v_blend.id
      loop
        if not v_ing.active then
          raise exception 'PRODUCT_NOT_FOUND: %', v_ing.name_fr;
        end if;
        v_ing_grams := round(v_ing.grams_per_kg::numeric * v_grams / 1000)::integer;
        continue when v_ing_grams = 0;
        v_line_cost := v_line_cost + v_ing_grams * v_ing.cost_per_kg / 1000;
        v_needs := jsonb_set(v_needs, array[v_ing.product_id::text],
                             to_jsonb(coalesce((v_needs ->> v_ing.product_id::text)::integer, 0) + v_ing_grams));
      end loop;
      v_line_cost := round(v_line_cost, 3);

      v_lines := v_lines || jsonb_build_object(
        'product_id', null, 'blend_id', v_blend.id,
        'name_fr', v_blend.name_fr, 'name_ar', v_blend.name_ar,
        'grams', v_grams, 'units', null, 'unit_price', v_price_kg,
        'line_total', v_line_total, 'line_cost', v_line_cost);
    else
      raise exception 'INVALID_ITEM: product_id ou blend_id requis';
    end if;

    v_subtotal := v_subtotal + v_line_total;
    v_cogs     := v_cogs + v_line_cost;
  end loop;

  -- Contrôle du stock (après cumul : un produit vendu seul ET dans un mélange compte deux fois).
  for v_need in
    select p.name_fr, p.stock_grams, n.value::integer as needed
    from jsonb_each_text(v_needs) n join public.products p on p.id = n.key::uuid
  loop
    if v_need.stock_grams < v_need.needed then
      raise exception 'INSUFFICIENT_STOCK: % (disponible % g, demandé % g)',
        v_need.name_fr, v_need.stock_grams, v_need.needed;
    end if;
  end loop;

  v_subtotal := round(v_subtotal, 3);
  v_cogs     := round(v_cogs, 3);
  v_discount := round(least(greatest(coalesce(p_discount, 0), 0), v_subtotal), 3);
  v_total    := v_subtotal - v_discount;

  insert into public.sales (price_type, subtotal, discount, total, cost_of_goods, gross_profit,
                            payment_method, customer_id, status, cashier_id, note)
  values (p_price_type, v_subtotal, v_discount, v_total, v_cogs, v_total - v_cogs,
          p_payment_method, v_customer_id, 'completed', auth.uid(), nullif(btrim(p_note), ''))
  returning id, sale_number into v_sale_id, v_sale_number;

  insert into public.sale_items (sale_id, product_id, blend_id, name_fr, name_ar, grams, units, unit_price, line_total, line_cost)
  select v_sale_id, x.product_id, x.blend_id, x.name_fr, x.name_ar, x.grams, x.units, x.unit_price, x.line_total, x.line_cost
  from jsonb_to_recordset(v_lines) as x(product_id uuid, blend_id uuid, name_fr text, name_ar text, grams integer,
                                        units integer, unit_price numeric, line_total numeric, line_cost numeric);

  with upd as (
    update public.products p
    set stock_grams = p.stock_grams - n.value::integer
    from jsonb_each_text(v_needs) n
    where p.id = n.key::uuid
    returning p.id, n.value::integer as grams, p.stock_grams
  )
  insert into public.stock_movements (product_id, type, grams, stock_after, sale_id, note, user_id)
  select upd.id, 'sale', -upd.grams, upd.stock_grams, v_sale_id, 'Vente #' || v_sale_number, auth.uid()
  from upd;

  if p_payment_method = 'credit' then
    update public.customers set credit_balance = credit_balance + v_total where id = v_customer_id;
  end if;

  return jsonb_build_object('id', v_sale_id, 'sale_number', v_sale_number, 'total', v_total);
end;
$$;

-- Logique commune annulation / retour : remet en stock exactement ce que la vente a déduit.
create or replace function public._reverse_sale(p_sale_id uuid, p_status text, p_note text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
begin
  if not public.is_staff() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'SALE_NOT_FOUND';
  end if;
  if v_sale.status <> 'completed' then
    raise exception 'SALE_NOT_COMPLETED';
  end if;
  -- Le caissier ne peut annuler / retourner que ses propres ventes du jour.
  if not public.is_owner() and (
       v_sale.cashier_id is distinct from auth.uid()
       or (v_sale.sale_date at time zone 'Africa/Tunis')::date <> (now() at time zone 'Africa/Tunis')::date) then
    raise exception 'NOT_AUTHORIZED: réservé au propriétaire' using errcode = '42501';
  end if;

  perform 1 from public.products
  where id in (select product_id from public.stock_movements where sale_id = p_sale_id and type = 'sale')
  order by id
  for update;

  with mv as (
    select product_id, -sum(grams)::integer as grams
    from public.stock_movements
    where sale_id = p_sale_id and type = 'sale'
    group by product_id
  ),
  upd as (
    update public.products p
    set stock_grams = p.stock_grams + mv.grams
    from mv
    where p.id = mv.product_id
    returning p.id, mv.grams, p.stock_grams
  )
  insert into public.stock_movements (product_id, type, grams, stock_after, sale_id, note, user_id)
  select upd.id, 'return', upd.grams, upd.stock_grams, p_sale_id,
         case when p_status = 'cancelled' then 'Annulation vente #' else 'Retour vente #' end || v_sale.sale_number,
         auth.uid()
  from upd;

  update public.sales
  set status = p_status,
      status_changed_at = now(),
      status_changed_by = auth.uid(),
      note = coalesce(nullif(btrim(p_note), ''), note)
  where id = p_sale_id;

  if v_sale.payment_method = 'credit' and v_sale.customer_id is not null then
    update public.customers set credit_balance = credit_balance - v_sale.total where id = v_sale.customer_id;
  end if;
end;
$$;

create or replace function public.cancel_sale(p_sale_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public._reverse_sale(p_sale_id, 'cancelled', p_note);
end;
$$;

create or replace function public.return_sale(p_sale_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public._reverse_sale(p_sale_id, 'returned', p_note);
end;
$$;

-- record_stock_movement (owner uniquement)
--   in         : + p_grams (réception)
--   out        : - p_grams (sortie)
--   loss       : - p_grams, p_reason obligatoire (damaged / spilled / expired)
--   adjustment : p_grams = stock réellement compté ; la différence est journalisée
create or replace function public.record_stock_movement(
  p_product_id  uuid,
  p_type        text,
  p_grams       integer,
  p_reason      text default null,
  p_note        text default null
)
returns public.stock_movements
language plpgsql security definer set search_path = public
as $$
declare
  v_product  public.products%rowtype;
  v_delta    integer;
  v_movement public.stock_movements%rowtype;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_type not in ('in', 'out', 'loss', 'adjustment') then
    raise exception 'INVALID_MOVEMENT_TYPE';
  end if;
  if p_grams is null or p_grams < 0 or (p_type <> 'adjustment' and p_grams = 0) then
    raise exception 'INVALID_QUANTITY';
  end if;
  if p_type = 'loss' and p_reason is null then
    raise exception 'REASON_REQUIRED';
  end if;
  if p_reason is not null and p_reason not in ('damaged', 'spilled', 'expired') then
    raise exception 'INVALID_REASON';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  v_delta := case p_type
               when 'in' then p_grams
               when 'adjustment' then p_grams - v_product.stock_grams
               else -p_grams
             end;
  if v_product.stock_grams + v_delta < 0 then
    raise exception 'INSUFFICIENT_STOCK: % (disponible % g, demandé % g)',
      v_product.name_fr, v_product.stock_grams, p_grams;
  end if;

  update public.products set stock_grams = stock_grams + v_delta where id = p_product_id;

  insert into public.stock_movements (product_id, type, grams, stock_after, reason, note, user_id)
  values (p_product_id, p_type, v_delta, v_product.stock_grams + v_delta,
          case when p_type = 'loss' then p_reason end, nullif(btrim(p_note), ''), auth.uid())
  returning * into v_movement;

  return v_movement;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Vues
--    Elles s'exécutent avec les droits de leur propriétaire : le filtre
--    is_staff() / is_owner() à l'intérieur fait office de contrôle d'accès.
-- ---------------------------------------------------------------------

-- Coûts d'achat : visibles par le propriétaire uniquement.
create or replace view public.product_costs as
select p.id as product_id, p.cost_per_kg
from public.products p
where (select public.is_owner());

create or replace view public.low_stock_products as
select p.id, p.name_fr, p.name_ar, p.category_id, p.stock_grams, p.min_stock_grams,
       p.min_stock_grams - p.stock_grams as missing_grams, p.expiry_date
from public.products p
where p.active
  and p.stock_grams <= p.min_stock_grams
  and (select public.is_staff());

-- Une ligne par jour (heure de Tunis), ventes validées uniquement.
-- Coût et marge sont NULL pour un caissier.
create or replace view public.daily_sales as
select (s.sale_date at time zone 'Africa/Tunis')::date as day,
       count(*)::integer                                        as orders,
       sum(s.subtotal)                                          as subtotal,
       sum(s.discount)                                          as discounts,
       sum(s.total)                                             as revenue,
       case when (select public.is_owner()) then sum(s.cost_of_goods) end as cost_of_goods,
       case when (select public.is_owner()) then sum(s.gross_profit) end  as gross_profit,
       coalesce(sum(s.total) filter (where s.payment_method = 'cash'), 0)   as cash_total,
       coalesce(sum(s.total) filter (where s.payment_method = 'card'), 0)   as card_total,
       coalesce(sum(s.total) filter (where s.payment_method = 'credit'), 0) as credit_total
from public.sales s
where s.status = 'completed'
  and (select public.is_staff())
group by 1;

-- Produits et mélanges vendus, en grammes, sur 7 et 30 jours.
create or replace view public.top_products as
select coalesce(si.product_id, si.blend_id)                                   as item_id,
       case when si.product_id is not null then 'product' else 'blend' end   as item_type,
       coalesce(p.name_fr, b.name_fr, max(si.name_fr))                         as name_fr,
       coalesce(p.name_ar, b.name_ar, max(si.name_ar))                         as name_ar,
       coalesce(sum(si.grams) filter (where s.sale_date >= now() - interval '7 days'), 0)::bigint  as grams_7d,
       coalesce(sum(si.grams) filter (where s.sale_date >= now() - interval '30 days'), 0)::bigint as grams_30d,
       sum(si.grams)::bigint                                                    as grams_total,
       coalesce(sum(si.line_total) filter (where s.sale_date >= now() - interval '30 days'), 0)  as revenue_30d
from public.sale_items si
join public.sales s on s.id = si.sale_id
left join public.products p on p.id = si.product_id
left join public.blends b on b.id = si.blend_id
where s.status = 'completed'
  and (select public.is_staff())
group by si.product_id, si.blend_id, p.name_fr, p.name_ar, b.name_fr, b.name_ar;

-- ---------------------------------------------------------------------
-- 5. Row Level Security et droits par colonne
-- ---------------------------------------------------------------------

alter table public.profiles          enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.blends            enable row level security;
alter table public.blend_ingredients enable row level security;
alter table public.customers         enable row level security;
alter table public.sales             enable row level security;
alter table public.sale_items        enable row level security;
alter table public.stock_movements   enable row level security;
alter table public.expenses          enable row level security;

-- profiles : chacun voit son profil, le propriétaire voit et modifie tout.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (select public.is_owner()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- Catalogue : lecture équipe, écriture propriétaire.
do $$
declare t text;
begin
  foreach t in array array['categories', 'products', 'blends', 'blend_ingredients'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using ((select public.is_staff()))', t);
    execute format('drop policy if exists %1$s_owner_write on public.%1$s', t);
    execute format('create policy %1$s_owner_write on public.%1$s for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
  end loop;
end $$;

-- Clients : lecture et création équipe, modification / suppression propriétaire.
drop policy if exists customers_select on public.customers;
create policy customers_select on public.customers for select to authenticated using ((select public.is_staff()));
drop policy if exists customers_insert on public.customers;
create policy customers_insert on public.customers for insert to authenticated with check ((select public.is_staff()));
drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy if exists customers_delete on public.customers;
create policy customers_delete on public.customers for delete to authenticated using ((select public.is_owner()));

-- Ventes, lignes, mouvements : lecture équipe. Écriture uniquement via les fonctions ci-dessus.
drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales for select to authenticated using ((select public.is_staff()));
drop policy if exists sale_items_select on public.sale_items;
create policy sale_items_select on public.sale_items for select to authenticated using ((select public.is_staff()));
drop policy if exists stock_movements_select on public.stock_movements;
create policy stock_movements_select on public.stock_movements for select to authenticated using ((select public.is_staff()));

-- Dépenses : propriétaire uniquement.
drop policy if exists expenses_owner_all on public.expenses;
create policy expenses_owner_all on public.expenses for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- Droits de table : rien pour anon (non connecté).
revoke all on all tables in schema public from anon;

-- Colonnes de coût / marge masquées : SELECT accordé colonne par colonne.
revoke select on public.products from authenticated;
grant select (id, name_fr, name_ar, category_id, sold_by, unit_grams, stock_grams, min_stock_grams,
              retail_price_per_kg, wholesale_price_per_kg, expiry_date, active, created_at, updated_at)
  on public.products to authenticated;

revoke select on public.sales from authenticated;
grant select (id, sale_number, sale_date, price_type, subtotal, discount, total, payment_method, customer_id,
              status, cashier_id, note, status_changed_at, status_changed_by, created_at)
  on public.sales to authenticated;

revoke select on public.sale_items from authenticated;
grant select (id, sale_id, product_id, blend_id, name_fr, name_ar, grams, units, unit_price, line_total)
  on public.sale_items to authenticated;

-- Le stock ne se modifie que par des mouvements (traçabilité) : pas d'écriture directe de stock_grams.
revoke insert, update on public.products from authenticated;
grant insert (name_fr, name_ar, category_id, sold_by, unit_grams, min_stock_grams, cost_per_kg,
              retail_price_per_kg, wholesale_price_per_kg, expiry_date, active)
  on public.products to authenticated;
grant update (name_fr, name_ar, category_id, sold_by, unit_grams, min_stock_grams, cost_per_kg,
              retail_price_per_kg, wholesale_price_per_kg, expiry_date, active)
  on public.products to authenticated;

revoke insert, update, delete on public.sales, public.sale_items, public.stock_movements from authenticated;
revoke insert, delete on public.profiles from authenticated;

-- Vues : équipe connectée uniquement.
revoke all on public.product_costs, public.low_stock_products, public.daily_sales, public.top_products from anon, public;
grant select on public.product_costs, public.low_stock_products, public.daily_sales, public.top_products to authenticated;

-- Fonctions : exécutables par les utilisateurs connectés uniquement.
revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.is_owner() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.complete_sale(jsonb, text, text, numeric, uuid, text, text) from public, anon;
revoke execute on function public.cancel_sale(uuid, text) from public, anon;
revoke execute on function public.return_sale(uuid, text) from public, anon;
revoke execute on function public.record_stock_movement(uuid, text, integer, text, text) from public, anon;
revoke execute on function public._reverse_sale(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.profiles_keep_one_owner() from public, anon, authenticated;

grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.complete_sale(jsonb, text, text, numeric, uuid, text, text) to authenticated;
grant execute on function public.cancel_sale(uuid, text) to authenticated;
grant execute on function public.return_sale(uuid, text) to authenticated;
grant execute on function public.record_stock_movement(uuid, text, integer, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Données de départ
-- ---------------------------------------------------------------------

insert into public.categories (slug, name_fr, name_ar, sort_order) values
  ('poudres',  'Poudres',  'مساحيق', 1),
  ('graines',  'Graines',  'بذور',   2),
  ('piments',  'Piments',  'فلفل',   3),
  ('melanges', 'Mélanges', 'خلطات',  4),
  ('ecorces',  'Écorces',  'لحاء',   5)
on conflict (slug) do nothing;

-- Prix en DT/kg, stock d'ouverture et minimum en grammes, péremption relative à aujourd'hui.
insert into public.products (name_fr, name_ar, category_id, sold_by, stock_grams, min_stock_grams,
                             cost_per_kg, retail_price_per_kg, wholesale_price_per_kg, expiry_date)
select v.name_fr, v.name_ar, c.id, 'weight', v.stock_g, v.min_g, v.cost, v.retail, v.wholesale, current_date + v.expiry_days
from (values
  ('Felfel a7mar — piment rouge moulu', 'فلفل أحمر مرحي', 'piments',  18000, 5000, 14.000, 24.000, 20.000, 240),
  ('Kammoun — cumin',                   'كمون',            'graines',   6200, 5000, 28.000, 45.000, 38.000, 300),
  ('Karouia — carvi',                   'كروية',           'graines',   8500, 3000, 16.000, 28.000, 24.000, 270),
  ('Curcuma',                           'كركم',            'poudres',   9000, 3000, 12.000, 22.000, 18.000, 200),
  ('Felfel k7al — poivre noir',         'فلفل أكحل',       'graines',   2400, 3000, 40.000, 65.000, 55.000, 330),
  ('Kosbor — coriandre en grains',      'كسبر',            'graines',   7000, 2000,  9.000, 16.000, 13.000, 360),
  ('Cannelle',                          'قرفة',            'ecorces',   7000, 2000, 26.000, 42.000, 36.000, 540),
  ('Harissa en poudre',                 'هريسة عربي',      'piments',  11000, 4000, 16.000, 28.000, 23.000,  20),
  ('Ras el hanout',                     'راس الحانوت',     'melanges',  4100, 3000, 24.000, 40.000, 34.000, 150),
  ('Tabel — coriandre moulue',          'تابل',            'poudres',   3200, 2500, 12.000, 22.000, 18.000, 180),
  ('Sanouj — nigelle',                  'سانوج',           'graines',   1500, 2000, 20.000, 34.000, 29.000, 400)
) as v(name_fr, name_ar, cat, stock_g, min_g, cost, retail, wholesale, expiry_days)
join public.categories c on c.slug = v.cat
on conflict (name_fr) do nothing;

-- Journal : stock d'ouverture des produits qui n'ont encore aucun mouvement.
insert into public.stock_movements (product_id, type, grams, stock_after, note, user_id)
select p.id, 'in', p.stock_grams, p.stock_grams, 'Stock d''ouverture', null
from public.products p
where p.stock_grams > 0
  and not exists (select 1 from public.stock_movements m where m.product_id = p.id);

insert into public.blends (name_fr, name_ar, retail_price_per_kg, wholesale_price_per_kg) values
  ('Tabel karouia',        'تابل وكروية',         26.000, 22.000),
  ('Ras el hanout maison', 'راس الحانوت دياري',   42.000, 36.000)
on conflict (name_fr) do nothing;

insert into public.blend_ingredients (blend_id, product_id, grams_per_kg)
select b.id, p.id, v.grams_per_kg
from (values
  ('Tabel karouia',        'Tabel — coriandre moulue',          500),
  ('Tabel karouia',        'Karouia — carvi',                   300),
  ('Tabel karouia',        'Felfel a7mar — piment rouge moulu', 150),
  ('Tabel karouia',        'Kammoun — cumin',                    50),
  ('Ras el hanout maison', 'Cannelle',                          250),
  ('Ras el hanout maison', 'Felfel k7al — poivre noir',         200),
  ('Ras el hanout maison', 'Curcuma',                           200),
  ('Ras el hanout maison', 'Kammoun — cumin',                   150),
  ('Ras el hanout maison', 'Kosbor — coriandre en grains',      100),
  ('Ras el hanout maison', 'Felfel a7mar — piment rouge moulu', 100)
) as v(blend, product, grams_per_kg)
join public.blends b on b.name_fr = v.blend
join public.products p on p.name_fr = v.product
on conflict (blend_id, product_id) do nothing;

commit;

-- Recharge le cache de l'API Supabase (PostgREST) pour voir les nouvelles tables tout de suite.
notify pgrst, 'reload schema';
