-- =====================================================================
--  Spice Shop — migration 007 : fiabilité (hors ligne, reçus)
--
--  À exécuter APRÈS 001 à 006 : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime aucune donnée.
--
--   * sales.client_ref : identifiant créé par la caisse pour chaque vente.
--     Unique : une vente envoyée deux fois (coupure réseau, vente faite
--     hors ligne puis synchronisée) n'est enregistrée qu'une seule fois.
--   * complete_sale_once() : enregistre la vente via complete_sale(), ou
--     renvoie la vente déjà enregistrée avec le même client_ref. Garde
--     l'heure réelle d'une vente faite hors ligne (7 jours maximum).
--   * shop_settings.receipt_width : largeur du papier du ticket (58 ou 80 mm).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Ventes : référence unique côté caisse
-- ---------------------------------------------------------------------

alter table public.sales add column if not exists client_ref uuid;
create unique index if not exists sales_client_ref_key on public.sales (client_ref);

-- Lecture seule pour l'application (les écritures passent par les fonctions).
grant select (client_ref) on public.sales to authenticated;

-- ---------------------------------------------------------------------
-- 2. complete_sale_once : vente idempotente
-- ---------------------------------------------------------------------

create or replace function public.complete_sale_once(
  p_client_ref      uuid,
  p_items           jsonb,
  p_price_type      text default 'retail',
  p_payment_method  text default 'cash',
  p_discount        numeric default 0,
  p_customer_id     uuid default null,
  p_customer_name   text default null,
  p_note            text default null,
  p_sale_date       timestamptz default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_existing  public.sales%rowtype;
  v_result    jsonb;
  v_date      timestamptz;
begin
  if not public.is_staff() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_client_ref is null then
    raise exception 'CLIENT_REF_REQUIRED';
  end if;

  -- Deux envois simultanés de la même vente attendent l'un l'autre.
  perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 7));

  select * into v_existing from public.sales where client_ref = p_client_ref;
  if found then
    return jsonb_build_object(
      'id', v_existing.id, 'sale_number', v_existing.sale_number,
      'total', v_existing.total, 'duplicate', true);
  end if;

  v_result := public.complete_sale(
    p_items, p_price_type, p_payment_method, p_discount,
    p_customer_id, p_customer_name, p_note);

  -- Heure réelle de la vente hors ligne, jamais dans le futur ni plus de 7 jours en arrière.
  v_date := greatest(least(coalesce(p_sale_date, now()), now()), now() - interval '7 days');

  update public.sales
  set client_ref = p_client_ref, sale_date = v_date
  where id = (v_result ->> 'id')::uuid;

  return v_result || jsonb_build_object('duplicate', false);
end;
$$;

revoke execute on function public.complete_sale_once(uuid, jsonb, text, text, numeric, uuid, text, text, timestamptz) from public, anon;
grant execute on function public.complete_sale_once(uuid, jsonb, text, text, numeric, uuid, text, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Largeur du ticket de caisse
-- ---------------------------------------------------------------------

alter table public.shop_settings add column if not exists receipt_width smallint not null default 80;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shop_settings_receipt_width_check') then
    alter table public.shop_settings
      add constraint shop_settings_receipt_width_check check (receipt_width in (58, 80));
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
