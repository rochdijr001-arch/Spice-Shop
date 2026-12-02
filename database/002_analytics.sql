-- =====================================================================
--  Spice Shop — migration 002 : analyses + paramètres de la boutique
--
--  À exécuter APRÈS 001_schema.sql : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime et ne modifie aucune table existante.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Paramètres de la boutique (une seule ligne) : imprimés sur les reçus
-- ---------------------------------------------------------------------

create table if not exists public.shop_settings (
  id              smallint primary key default 1 check (id = 1),
  name            text not null default 'Spice Store',
  address         text not null default '',
  phone           text not null default '',
  tax_id          text not null default '',
  receipt_footer  text not null default 'Merci de votre visite !',
  updated_at      timestamptz not null default now()
);

insert into public.shop_settings (id) values (1) on conflict (id) do nothing;

drop trigger if exists shop_settings_set_updated_at on public.shop_settings;
create trigger shop_settings_set_updated_at before update on public.shop_settings
  for each row execute function public.set_updated_at();

alter table public.shop_settings enable row level security;

drop policy if exists shop_settings_select on public.shop_settings;
create policy shop_settings_select on public.shop_settings for select to authenticated
  using ((select public.is_staff()));
drop policy if exists shop_settings_update on public.shop_settings;
create policy shop_settings_update on public.shop_settings for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

revoke all on public.shop_settings from anon;
revoke insert, delete, truncate on public.shop_settings from authenticated;

-- ---------------------------------------------------------------------
-- 2. analytics_sales(du, au) — propriétaire uniquement
--    Dates incluses, en heure de Tunis. Ventes validées uniquement.
--    Le chiffre d'affaires par produit répartit la remise de la vente
--    au prorata des lignes : la somme des produits = CA total.
-- ---------------------------------------------------------------------

create or replace function public.analytics_sales(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'INVALID_PERIOD';
  end if;

  with period_sales as (
    select s.*, (s.sale_date at time zone 'Africa/Tunis')::date as day
    from public.sales s
    where (s.sale_date at time zone 'Africa/Tunis')::date between p_from and p_to
  ),
  done as (
    select * from period_sales where status = 'completed'
  ),
  lines as (
    select si.sale_id, si.product_id, si.blend_id, si.name_fr, si.name_ar, si.grams, si.line_cost,
           case when d.subtotal > 0 then si.line_total * d.total / d.subtotal else 0 end as net_revenue
    from public.sale_items si
    join done d on d.id = si.sale_id
  )
  select jsonb_build_object(
    'kpis', (
      select jsonb_build_object(
        'revenue',           coalesce(sum(total), 0),
        'subtotal',          coalesce(sum(subtotal), 0),
        'discounts',         coalesce(sum(discount), 0),
        'discounted_orders', count(*) filter (where discount > 0),
        'cogs',              coalesce(sum(cost_of_goods), 0),
        'gross_profit',      coalesce(sum(gross_profit), 0),
        'orders',            count(*),
        'grams_sold',        coalesce((select sum(grams) from lines), 0),
        'expenses',          coalesce((select sum(amount) from public.expenses e where e.expense_date between p_from and p_to), 0),
        'returned_count',    (select count(*) from period_sales where status = 'returned'),
        'returned_total',    coalesce((select sum(total) from period_sales where status = 'returned'), 0),
        'cancelled_count',   (select count(*) from period_sales where status = 'cancelled'),
        'cancelled_total',   coalesce((select sum(total) from period_sales where status = 'cancelled'), 0)
      )
      from done
    ),
    'by_day', (
      select coalesce(jsonb_agg(x order by x.day), '[]'::jsonb)
      from (
        select day, sum(total) as revenue, sum(cost_of_goods) as cogs, sum(gross_profit) as gross_profit, count(*) as orders
        from done group by day
      ) x
    ),
    'by_price_type', (
      select coalesce(jsonb_agg(x), '[]'::jsonb)
      from (
        select price_type, count(*) as orders, sum(total) as revenue, sum(gross_profit) as gross_profit
        from done group by price_type
      ) x
    ),
    'by_payment', (
      select coalesce(jsonb_agg(x), '[]'::jsonb)
      from (
        select payment_method, count(*) as orders, sum(total) as revenue
        from done group by payment_method
      ) x
    ),
    'by_product', (
      select coalesce(jsonb_agg(x order by x.revenue desc), '[]'::jsonb)
      from (
        select coalesce(l.product_id, l.blend_id)                             as item_id,
               case when l.product_id is null then 'blend' else 'product' end as item_type,
               coalesce(p.name_fr, b.name_fr, max(l.name_fr))                 as name_fr,
               coalesce(p.name_ar, b.name_ar, max(l.name_ar))                 as name_ar,
               p.category_id,
               sum(l.grams)::bigint                                           as grams,
               round(sum(l.net_revenue), 3)                                   as revenue,
               round(sum(l.line_cost), 3)                                     as cogs,
               round(sum(l.net_revenue - l.line_cost), 3)                     as gross_profit,
               count(distinct l.sale_id)                                      as orders
        from lines l
        left join public.products p on p.id = l.product_id
        left join public.blends b on b.id = l.blend_id
        group by l.product_id, l.blend_id, p.name_fr, p.name_ar, p.category_id, b.name_fr, b.name_ar
      ) x
    ),
    'customers', (
      select coalesce(jsonb_agg(x order by x.revenue desc), '[]'::jsonb)
      from (
        select c.id, c.name, c.is_wholesale, c.credit_balance, count(*) as orders, sum(d.total) as revenue
        from done d join public.customers c on c.id = d.customer_id
        group by c.id, c.name, c.is_wholesale, c.credit_balance
      ) x
    )
  )
  into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. analytics_stock(du, au) — propriétaire uniquement
--    Valeur du stock au coût, stock en début / fin de période (reconstitué
--    depuis le journal des mouvements), grammes vendus, dernière vente,
--    pertes par raison.
-- ---------------------------------------------------------------------

create or replace function public.analytics_stock(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_start  timestamptz;
  v_end    timestamptz;
  v_result jsonb;
begin
  if not public.is_owner() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'INVALID_PERIOD';
  end if;

  v_start := p_from::timestamp at time zone 'Africa/Tunis';
  v_end   := (p_to + 1)::timestamp at time zone 'Africa/Tunis';

  with after_start as (
    select product_id, sum(grams) as g from public.stock_movements where movement_date >= v_start group by product_id
  ),
  after_end as (
    select product_id, sum(grams) as g from public.stock_movements where movement_date >= v_end group by product_id
  ),
  sold as (
    -- grammes réellement sortis par des ventes validées (inclut les ingrédients des mélanges)
    select m.product_id,
           -sum(m.grams) filter (where s.sale_date >= v_start and s.sale_date < v_end) as period_g,
           -sum(m.grams) filter (where s.sale_date >= now() - interval '30 days')     as last30_g,
           max(s.sale_date)                                                            as last_sale_at
    from public.stock_movements m
    join public.sales s on s.id = m.sale_id
    where m.type = 'sale' and s.status = 'completed'
    group by m.product_id
  ),
  losses as (
    select product_id, reason, -sum(grams) as g
    from public.stock_movements
    where type = 'loss' and movement_date >= v_start and movement_date < v_end
    group by product_id, reason
  )
  select jsonb_build_object(
    'products', (
      select coalesce(jsonb_agg(x order by x.stock_value desc), '[]'::jsonb)
      from (
        select p.id, p.name_fr, p.name_ar, p.category_id, p.active, p.created_at,
               p.stock_grams, p.min_stock_grams, p.cost_per_kg,
               round(p.stock_grams * p.cost_per_kg / 1000, 3)              as stock_value,
               p.stock_grams - coalesce(a_s.g, 0)                           as stock_start,
               p.stock_grams - coalesce(a_e.g, 0)                           as stock_end,
               coalesce(so.period_g, 0)                                     as sold_period_grams,
               coalesce(so.last30_g, 0)                                     as sold_30d_grams,
               so.last_sale_at
        from public.products p
        left join after_start a_s on a_s.product_id = p.id
        left join after_end a_e on a_e.product_id = p.id
        left join sold so on so.product_id = p.id
      ) x
    ),
    'losses', (
      select coalesce(jsonb_agg(x order by x.value desc), '[]'::jsonb)
      from (
        select l.product_id, p.name_fr, p.name_ar, l.reason, l.g as grams,
               round(l.g * p.cost_per_kg / 1000, 3) as value
        from losses l join public.products p on p.id = l.product_id
      ) x
    )
  )
  into v_result;

  return v_result;
end;
$$;

revoke execute on function public.analytics_sales(date, date) from public, anon;
revoke execute on function public.analytics_stock(date, date) from public, anon;
grant execute on function public.analytics_sales(date, date) to authenticated;
grant execute on function public.analytics_stock(date, date) to authenticated;

commit;

notify pgrst, 'reload schema';
