-- =====================================================================
--  Spice Shop — migration 005 : simplicité (préférences, mode caissier)
--
--  À exécuter APRÈS 001 à 004 : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime aucune donnée.
--
--   * user_settings : langue par défaut (fr / ar) et « grand texte »,
--     une ligne par utilisateur, chacun ne voit et ne modifie que la sienne.
--   * Mode caissier : un caissier ne lit plus que SES ventes récentes
--     (24 dernières heures, pour couvrir le passage de minuit) ; le
--     propriétaire continue de tout voir.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Préférences par utilisateur
-- ---------------------------------------------------------------------

create table if not exists public.user_settings (
  user_id     uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  lang        text not null default 'fr' check (lang in ('fr', 'ar')),
  large_text  boolean not null default false,
  updated_at  timestamptz not null default now()
);

drop trigger if exists user_settings_set_updated_at on public.user_settings;
create trigger user_settings_set_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

drop policy if exists user_settings_own on public.user_settings;
create policy user_settings_own on public.user_settings for all to authenticated
  using (user_id = auth.uid() and (select public.is_staff()))
  with check (user_id = auth.uid() and (select public.is_staff()));

revoke all on public.user_settings from anon;
revoke truncate on public.user_settings from authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;

-- ---------------------------------------------------------------------
-- 2. Mode caissier : ventes visibles = les siennes, récentes
--    (les fonctions complete_sale / cancel_sale et les vues ne changent pas)
-- ---------------------------------------------------------------------

drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales for select to authenticated
  using (
    (select public.is_owner())
    or ((select public.is_staff())
        and cashier_id = auth.uid()
        and sale_date > now() - interval '24 hours')
  );

drop policy if exists sale_items_select on public.sale_items;
create policy sale_items_select on public.sale_items for select to authenticated
  using (
    (select public.is_owner())
    or exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and s.cashier_id = auth.uid()
        and s.sale_date > now() - interval '24 hours'
        and (select public.is_staff())
    )
  );

commit;

notify pgrst, 'reload schema';
