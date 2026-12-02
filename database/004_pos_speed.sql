-- =====================================================================
--  Spice Shop — migration 004 : caisse rapide
--
--  À exécuter APRÈS 001, 002 et 003 : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime aucune donnée.
--
--   * products.aliases   : autres noms pour la recherche (FR, AR, tunisien)
--                          ex. « kammoun, cumin, كمون »
--   * products.image_url : photo du produit (bucket Storage « product-images »)
--   * products.pinned    : épinglé dans les « Favoris » de la caisse
--   * vue pos_favorites  : nombre de ventes par produit sur 30 jours
--   * bucket Storage public « product-images » : lecture pour tous,
--     écriture réservée au propriétaire
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Nouvelles colonnes produits
-- ---------------------------------------------------------------------

alter table public.products add column if not exists aliases   text    not null default '';
alter table public.products add column if not exists image_url text;
alter table public.products add column if not exists pinned    boolean not null default false;

-- Les droits sur products sont accordés colonne par colonne (001) :
-- les nouvelles colonnes doivent être ajoutées explicitement.
grant select (aliases, image_url, pinned) on public.products to authenticated;
grant insert (aliases, image_url, pinned) on public.products to authenticated;
grant update (aliases, image_url, pinned) on public.products to authenticated;

-- Noms tunisiens / français / arabes des produits de départ (seulement s'ils sont encore vides).
update public.products p
set aliases = v.aliases
from (values
  ('Felfel a7mar — piment rouge moulu', 'felfel, a7mar, ahmar, piment, paprika, فلفل, فلفل احمر'),
  ('Kammoun — cumin',                   'kammoun, kamoun, cumin, كمون'),
  ('Karouia — carvi',                   'karouia, karwiya, carvi, كروية'),
  ('Curcuma',                           'curcuma, kurkum, safran des indes, كركم'),
  ('Felfel k7al — poivre noir',         'felfel k7al, kahel, poivre, poivre noir, فلفل اكحل'),
  ('Kosbor — coriandre en grains',      'kosbor, kousbor, coriandre, كسبر'),
  ('Cannelle',                          'cannelle, karfa, qarfa, قرفة'),
  ('Harissa en poudre',                 'harissa, hrissa, هريسة'),
  ('Ras el hanout',                     'ras el hanout, rass, راس الحانوت'),
  ('Tabel — coriandre moulue',          'tabel, tebel, coriandre moulue, تابل'),
  ('Sanouj — nigelle',                  'sanouj, nigelle, habba sawda, سانوج, حبة سوداء')
) as v(name_fr, aliases)
where p.name_fr = v.name_fr and p.aliases = '';

-- ---------------------------------------------------------------------
-- 2. Favoris de la caisse : ventes des 30 derniers jours par produit
-- ---------------------------------------------------------------------

create or replace view public.pos_favorites as
select si.product_id,
       count(distinct si.sale_id)::integer as orders_30d,
       sum(si.grams)::bigint               as grams_30d
from public.sale_items si
join public.sales s on s.id = si.sale_id
where si.product_id is not null
  and s.status = 'completed'
  and s.sale_date >= now() - interval '30 days'
  and (select public.is_staff())
group by si.product_id;

revoke all on public.pos_favorites from anon, public;
grant select on public.pos_favorites to authenticated;

-- ---------------------------------------------------------------------
-- 3. Photos des produits : bucket Storage public « product-images »
--    (lecture publique pour afficher les images, écriture propriétaire)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_read on storage.objects;
create policy product_images_read on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists product_images_owner_insert on storage.objects;
create policy product_images_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_owner()));

drop policy if exists product_images_owner_update on storage.objects;
create policy product_images_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_owner()))
  with check (bucket_id = 'product-images' and (select public.is_owner()));

drop policy if exists product_images_owner_delete on storage.objects;
create policy product_images_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_owner()));

commit;

notify pgrst, 'reload schema';
