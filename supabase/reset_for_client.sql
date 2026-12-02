-- =====================================================================
--  Spice Shop — REMISE À ZÉRO avant livraison au client
--
--  ⚠ IRRÉVERSIBLE. Faire une sauvegarde AVANT de l'exécuter.
--
--  Supprime TOUTES les données de test :
--    ventes, lignes de vente, mouvements de stock, dépenses, clients,
--    produits, mélanges (et leurs recettes).
--  Remet les compteurs à zéro (le prochain reçu sera V00001).
--
--  CONSERVE : tables, fonctions, vues, règles RLS, droits, catégories,
--  paramètres de la boutique, profils et comptes de connexion.
--
--  Utilisation : Supabase > SQL Editor > New query > coller > Run.
-- =====================================================================

begin;

-- Toutes les tables qui se référencent mutuellement sont vidées ensemble.
-- Pas de CASCADE : si une autre table dépendait de celles-ci, le script
-- s'arrêterait avec une erreur au lieu de la vider sans prévenir.
truncate table
  public.sale_items,
  public.stock_movements,
  public.sales,
  public.expenses,
  public.customers,
  public.blend_ingredients,
  public.blends,
  public.products
restart identity;

commit;

-- Vérification : toutes les lignes doivent afficher 0, sauf categories (5).
select 'products' as table_name, count(*) from public.products
union all select 'blends', count(*) from public.blends
union all select 'blend_ingredients', count(*) from public.blend_ingredients
union all select 'customers', count(*) from public.customers
union all select 'sales', count(*) from public.sales
union all select 'sale_items', count(*) from public.sale_items
union all select 'stock_movements', count(*) from public.stock_movements
union all select 'expenses', count(*) from public.expenses
union all select 'categories (conservées)', count(*) from public.categories;

-- ---------------------------------------------------------------------
-- OPTIONNEL — comptes de test. NE PAS exécuter sans accord explicite.
-- Retirer les "--" des deux lignes ci-dessous pour supprimer UNIQUEMENT
-- les deux comptes de test (leurs profils partent avec eux).
-- ---------------------------------------------------------------------
-- delete from auth.users
-- where email in ('test.proprietaire@spice-test.tn', 'test.caissier@spice-test.tn');
