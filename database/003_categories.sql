-- =====================================================================
--  Spice Shop — migration 003 : gestion des catégories
--
--  À exécuter APRÈS 001 et 002 : Supabase > SQL Editor > New query >
--  coller tout ce fichier > Run. Transactionnel et relançable.
--  Ne supprime aucune donnée.
--
--   * Noms uniques sans tenir compte des majuscules (FR, et AR s'il est rempli).
--   * Identifiant interne (slug) et ordre d'affichage générés automatiquement.
--   * Suppression refusée tant que des produits sont dans la catégorie.
--   * Droits : le propriétaire crée / renomme / supprime, le caissier lit.
-- =====================================================================

begin;

-- Noms nettoyés et non vides
update public.categories set name_fr = btrim(name_fr), name_ar = btrim(name_ar)
where name_fr <> btrim(name_fr) or name_ar <> btrim(name_ar);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'categories_name_fr_not_blank') then
    alter table public.categories add constraint categories_name_fr_not_blank check (btrim(name_fr) <> '');
  end if;
end $$;

-- Unicité insensible à la casse
create unique index if not exists categories_name_fr_ci_key on public.categories (lower(btrim(name_fr)));
create unique index if not exists categories_name_ar_ci_key on public.categories (lower(btrim(name_ar))) where btrim(name_ar) <> '';

-- Avant insertion / modification : noms nettoyés, slug et ordre automatiques
create or replace function public.categories_before_write()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.name_fr := btrim(new.name_fr);
  new.name_ar := btrim(coalesce(new.name_ar, ''));
  if tg_op = 'INSERT' then
    if new.slug is null or btrim(new.slug) = '' then
      new.slug := 'cat-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    end if;
    if coalesce(new.sort_order, 0) = 0 then
      select coalesce(max(sort_order), 0) + 1 into new.sort_order from public.categories;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists categories_before_write on public.categories;
create trigger categories_before_write before insert or update on public.categories
  for each row execute function public.categories_before_write();

-- Suppression refusée si la catégorie contient encore des produits (actifs ou non)
create or replace function public.categories_before_delete()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.products where category_id = old.id;
  if v_count > 0 then
    raise exception 'CATEGORY_NOT_EMPTY: %', v_count using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists categories_before_delete on public.categories;
create trigger categories_before_delete before delete on public.categories
  for each row execute function public.categories_before_delete();

revoke execute on function public.categories_before_write() from public, anon, authenticated;
revoke execute on function public.categories_before_delete() from public, anon, authenticated;

-- Droits (déjà posés par 001, réaffirmés ici) : lecture équipe, écriture propriétaire
alter table public.categories enable row level security;
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select to authenticated
  using ((select public.is_staff()));
drop policy if exists categories_owner_write on public.categories;
create policy categories_owner_write on public.categories for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

revoke all on public.categories from anon;
revoke truncate on public.categories from authenticated;
grant select, insert, update, delete on public.categories to authenticated;

commit;

notify pgrst, 'reload schema';
