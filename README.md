# Spice Store — Guide d'utilisation

Application de gestion de la boutique : caisse, stock, clients, fin de journée et analyses.
Montants en dinars tunisiens (DT), poids en grammes et kilos. Le bouton **العربية** en haut de l'écran passe l'application en arabe (de droite à gauche).

## 1. Premier démarrage

À la toute première connexion du propriétaire, un **assistant** s'ouvre (5 étapes, 2 minutes) :

1. **Boutique** : nom, téléphone, adresse.
2. **Logo et reçu** : choisissez un logo (photo ou image) et le message en bas du reçu. Un aperçu du reçu s'affiche à côté.
3. **Catégories** : touchez celles que vous vendez (Poudres, Graines, Piments, Mélanges…) ou tapez les vôtres séparées par une virgule.
4. **Produits** : ajoutez vos premières épices (nom, catégorie, prix au kilo, stock en kilos), ou **importez un fichier Excel** (voir § 4).
5. **Terminé** : **Ouvrir la caisse** ou **Tableau de bord**.

Le bouton **Passer** ferme l'assistant définitivement. Tout reste modifiable ensuite dans **Paramètres** et **Stock**.

## 2. Se connecter, rôles et préférences

1. Ouvrez l'adresse de l'application (ou l'icône installée, voir § 13).
2. Entrez votre **e-mail** et votre **mot de passe**, puis **Se connecter**.

| Rôle | Voit et peut faire |
|---|---|
| **Propriétaire** | Tout : caisse, produits, prix, coûts, stock, clients et crédits, clôture de caisse, résumés, analyses, paramètres. |
| **Caissier** | **Mode caisse** : seulement la **Caisse** et **Mes ventes du jour** (ses propres ventes d'aujourd'hui), en plein écran, sans menu. Il ne voit ni les coûts, ni les marges, ni les autres pages. |

**Préférences** (chaque personne a les siennes, retrouvées sur n'importe quel appareil) :
- Propriétaire : **Paramètres → Mes préférences**. Caissier : bouton **Préférences** (icône de réglages) en haut de la caisse.
- **Langue par défaut** : Français ou العربية.
- **Grand texte** : tout l'écran en plus gros caractères.
- Caissier : bouton **Plein écran** en haut à droite.

## 3. Ajouter et modifier un produit

Page **Stock** → **Nouveau produit**.

- **Nom** en français (obligatoire) et en arabe.
- **Autres noms (pour la recherche)** : tous les noms que les clients utilisent, séparés par des virgules, par exemple `kammoun, cumin, كمون`. La caisse trouve le produit avec n'importe lequel (français, arabe ou tunisien, même écrit « felfel a7mar »).
- **Photo** : **Ajouter une photo** (elle est réduite automatiquement). Sans photo, une icône s'affiche.
- **Épinglé dans les Favoris de la caisse** : le produit reste toujours dans la rangée « Favoris » (aussi possible avec l'étoile sur la tuile, à la caisse).
- **Vendu** : *au poids* (le plus courant) ou *à l'unité* (sachet, pot : indiquez le poids d'une unité).
- **Prix détail** et **prix gros** : en DT **par kilo**. **Coût d'achat** par kilo (propriétaire seulement) pour calculer la marge.
- **Stock minimum** : en dessous, alerte « Stock bas ». **Stock d'ouverture** : la quantité d'aujourd'hui.
- **Date de péremption** : un badge apparaît 30 jours avant.

Pour ne plus proposer un produit : décochez **Actif** (l'historique est conservé).

## 4. Importer des produits depuis Excel

Page **Stock** → **Importer** (ou à l'étape 4 de l'assistant).

1. **Télécharger le modèle Excel** : un fichier avec les bonnes colonnes, un exemple et un onglet d'aide.
2. Remplissez-le (une ligne par produit). Les colonnes marquées `*` sont obligatoires. Les virgules sont acceptées (`12,5`).
3. **Choisir le fichier** (.xlsx ou .csv).
4. **Aperçu avant enregistrement** : chaque ligne est marquée **Nouveau**, **Mise à jour** (un produit du même nom existe déjà) ou **Erreur** avec la raison (prix manquant, nombre invalide…). Rien n'est enregistré à ce stade.
5. **Importer N produit(s)** : les lignes en erreur sont ignorées. Les catégories inconnues sont créées. Le stock d'ouverture est enregistré comme une entrée de stock.

## 5. Entrées, pertes et inventaire

Page **Stock** → bouton **Mouvement** sur la ligne du produit : **Entrée** (marchandise reçue), **Sortie**, **Perte** (raison obligatoire) ou **Ajustement** (tapez le stock réellement compté).

Après chaque mouvement, un message **Annuler** reste 10 secondes à l'écran pour corriger une erreur.

## 6. Vendre (Caisse)

1. En haut : **Détail** ou **Gros**.
2. Touchez une épice : grandes tuiles avec photo et prix au kilo. Les **Favoris** en haut regroupent automatiquement les 8 meilleures ventes du mois et les produits épinglés (étoile).
3. Choisissez la quantité :
   - **Par poids** : 50 g, 100 g, 250 g, 500 g, 1 kg, ou tapez le poids (g ou kg).
   - **Par montant** : le client demande « pour 5 dinars » → tapez `5`, l'application calcule les grammes.
4. Paiement : **Espèces**, **Carte** ou **Crédit** (nom du client obligatoire ; le montant s'ajoute à ce qu'il doit). Remise éventuelle en DT.
5. Espèces : tapez le **Montant reçu** (ou touchez un billet proposé) → la **Monnaie à rendre** s'affiche en grand.
6. **Valider la vente** → le reçu s'affiche → **Imprimer**.

Pas de question « Êtes-vous sûr ? » : après la vente, un message **Annuler** reste **10 secondes**. Il annule la vente, remet le stock et remet le panier pour corriger.

**Répéter la dernière vente** : remet dans le panier les articles de la vente précédente (client habituel).

**Raccourcis clavier** (bouton clavier en haut de la caisse pour les revoir) :

| Touche | Action |
|---|---|
| **F2** | Nouvelle vente (vide tout) |
| **F4** | Aller à la recherche (tapez le nom puis **Entrée** pour choisir le premier produit) |
| **Entrée** | Ajouter la quantité tapée ; sur un champ vide : **valider la vente** |
| **Échap** | Vider le panier (avec **Annuler** pendant 10 s) |

**Retour ou annulation plus tard** : page **Historique ventes** → **Retour** ou **Annuler** (une confirmation est demandée). Le bouton **Reçu** réimprime n'importe quel reçu.

## 7. Clients et crédits (propriétaire)

Page **Clients & crédit** : la liste des clients, ceux qui doivent le plus en premier.

- **Paiement reçu (X DT)** : un seul toucher quand le client paie tout. **Annuler** pendant 10 s en cas d'erreur.
- **Autre montant…** : paiement partiel, en espèces ou par carte.
- **Rappel WhatsApp** : ouvre WhatsApp avec un message poli déjà écrit (montant dû, nom de la boutique). Il suffit d'envoyer. Ajoutez le téléphone du client pour l'utiliser.
- **Historique** : tous les achats à crédit et les paiements du client.
- **Seulement ceux qui doivent** : filtre rapide.

## 8. Bon de commande (propriétaire)

Page **Bon de commande** : les produits sous le minimum ou proches, les plus urgents en premier.

- **Quantité suggérée** : de quoi revenir à 2 fois le stock minimum (arrondi au demi-kilo). Modifiable.
- Décochez ce que vous ne voulez pas commander. **Afficher tous les produits** pour ajouter autre chose.
- **WhatsApp du fournisseur** (gardé pour la prochaine fois) puis **Envoyer par WhatsApp** : la liste part toute prête.
- **Imprimer** : bon de commande propre sur papier.

## 9. Clôture de caisse (fin de journée)

Page **Clôture de caisse** :

1. **Fond de caisse du matin** (retenu pour le lendemain) et **Sorties d'espèces** (achats payés en liquide, livreur…).
2. **Espèces comptées** : tapez le total, ou activez **Compter billets et pièces** et tapez le nombre de chaque billet/pièce.
3. L'écran montre les **espèces attendues** (fond + ventes en espèces + crédits remboursés en espèces − sorties) et la **différence** : **Caisse juste**, **Il manque** ou **Surplus**.
4. **Enregistrer la clôture** : elle est gardée dans l'historique (« Dernières clôtures »). Elle peut être corrigée plus tard.
5. **Imprimer le rapport** : totaux par mode de paiement (espèces, carte, crédit) et le comptage.

## 10. Résumé du jour

Page **Résumé du jour** (choisissez une autre date si besoin) : chiffre d'affaires, marge brute, nombre de commandes, panier moyen, paiements, meilleures ventes et stock bas.

- **Partager sur WhatsApp** : envoie le résumé en texte (à vous-même, à un associé…).
- **Copier** : pour le coller ailleurs. **Imprimer** : version papier.

## 11. Tableau de bord et analyses (propriétaire)

- **Tableau de bord** : chiffre et marge du jour, commandes, ventes de la semaine, alertes de stock, meilleures ventes.
- **Analyses** : périodes **Aujourd'hui / Cette semaine / Ce mois / Personnalisé**, comparées à la période précédente.
  **Chiffre d'affaires − Coût des marchandises = Marge brute − Dépenses = Bénéfice net.**
  Ajoutez vos dépenses (loyer, électricité, salaires…) dans l'onglet **Profit**. Une dépense supprimée peut être rétablie avec **Annuler** pendant 10 s.

## 12. Paramètres (propriétaire)

- **Mes préférences** : langue et grand texte (voir § 2).
- **Boutique** : logo, nom, adresse, téléphone, matricule fiscal et message imprimés sur les reçus.
- **Largeur du papier** de l'imprimante à tickets : **80 mm** (la plupart des imprimantes de caisse) ou **58 mm** (petites imprimantes portables). Le reçu imprimé fait exactement cette largeur, sans marge, avec le logo et le message du bas ; le papier s'arrête juste après.
  Dans la fenêtre d'impression : choisissez l'imprimante à tickets, **Marges : aucune**, échelle **100 %**.
- **Équipe** : changer le rôle d'un compte ou le désactiver. Pour créer un caissier : Supabase → *Authentication* → *Users* → *Add user* (cocher *Auto Confirm User*).
- **Sauvegarde** : voir § 14.

## 13. Application installée et coupure d'internet

**Installer l'application** (une icône comme une vraie application, en plein écran) :
- Ordinateur (Chrome ou Edge) : icône **Installer** à droite de la barre d'adresse.
- Android (Chrome) : menu **⋮** → **Ajouter à l'écran d'accueil** / **Installer l'application**.
- iPhone / iPad (Safari) : bouton **Partager** → **Sur l'écran d'accueil**.

**Si internet coupe**, la caisse continue :
- Un badge rouge **Hors ligne** apparaît en haut.
- Les ventes sont **gardées sur l'appareil** (le reçu indique « Hors ligne », le numéro de vente est donné à l'envoi). Le stock affiché diminue tout de suite.
- Un bouton **N à envoyer** indique les ventes en attente. **Dès qu'internet revient, elles partent toutes seules**, dans l'ordre, avec leur heure réelle. Une vente n'est **jamais enregistrée deux fois**, même si l'envoi est répété.
- Si une vente est refusée à l'envoi (par exemple le stock a été vendu entre-temps), elle reste dans **N à envoyer** avec la raison ; le propriétaire peut la **Supprimer** et la refaire.
- L'application doit avoir été ouverte au moins une fois avec internet sur cet appareil. **Ne videz pas les données du navigateur** tant qu'il reste des ventes à envoyer.
- Hors ligne, seule la caisse fonctionne ; les autres pages reviennent avec internet.

## 14. Sauvegardes

**Export Excel (propriétaire)** — **Paramètres → Sauvegarde → Exporter toutes les données (Excel)**.
Un fichier `sauvegarde-spice-AAAA-MM-JJ.xlsx` avec un onglet par table : produits, coûts, catégories, ventes et lignes de vente, mouvements de stock, clients, paiements clients, dépenses, clôtures de caisse, équipe, boutique.
À faire **une fois par semaine** et à garder hors de l'ordinateur (clé USB, Google Drive). Les photos ne sont pas dans le fichier (elles restent dans Supabase Storage).

**Sauvegarde automatique Supabase** (copie complète de la base, à restaurer par l'installateur) :
1. Tableau de bord Supabase → votre projet → **Database → Backups**.
2. Sur les offres payantes (Pro et au-dessus), Supabase fait **une sauvegarde complète chaque jour** et la garde plusieurs jours (7 jours en Pro). Vérifiez sur cette page qu'elles apparaissent bien. L'option **Point-in-Time Recovery** permet de revenir à une minute précise.
3. Sur l'offre gratuite, il n'y a pas de sauvegarde téléchargeable : faites l'export Excel chaque semaine **et** une copie manuelle de temps en temps :
   ```bash
   npx supabase db dump --db-url "CHAÎNE_DE_CONNEXION" -f sauvegarde-schema.sql
   npx supabase db dump --db-url "CHAÎNE_DE_CONNEXION" --data-only -f sauvegarde-donnees.sql
   ```
   La chaîne de connexion se trouve dans Supabase → **Connect** (bouton en haut du projet). Elle contient le mot de passe de la base : ne la partagez pas et ne la mettez jamais dans le code.
4. Restaurer : depuis **Database → Backups** (offres payantes), ou en exécutant les fichiers `.sql` dans un projet Supabase vide.

---

## Installation technique (pour l'installateur)

1. **Base Supabase** : dans *SQL Editor*, exécuter **dans l'ordre**, chacun en entier :
   `database/001_schema.sql` → `002_analytics.sql` → `003_categories.sql` → `004_pos_speed.sql` → `005_simplicity.sql` → `006_owner_tools.sql` → `007_reliability.sql`.
   Chaque fichier est relançable et ne supprime aucune donnée. Sur une base existante, exécutez seulement ceux qui manquent. Si une page affiche « exécutez les fichiers database/00X_*.sql manquants », un fichier n'a pas été passé.
   - `004` : photos (stockage `product-images`), autres noms, favoris.
   - `005` : préférences par utilisateur, caissier limité à ses ventes du jour.
   - `006` : logo, assistant, paiements des crédits, clôtures de caisse.
   - `007` : ventes hors ligne sans doublon (`client_ref` unique, `complete_sale_once`), largeur des reçus.
2. Créer le premier compte dans *Authentication → Users* : il devient automatiquement **propriétaire**.
3. Copier `.env.example` en `.env` et renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique, jamais la clé `service_role`).
4. `npm install` puis `npm run dev` (développement) ou `npm run build` (production). Le build produit aussi l'application installable (`manifest.webmanifest`, `sw.js`, icônes dans `public/`). L'application doit être servie en **HTTPS** pour être installable et fonctionner hors ligne.
5. **Matériel** : balance et lecteur de codes-barres ne sont pas branchés pour l'instant. Le point d'entrée est prêt dans `src/lib/devices.ts` (un poids stable remplit le poids du produit choisi, un code-barres choisit le produit dont les « Autres noms » contiennent ce code).

`supabase/reset_for_client.sql` efface toutes les ventes, stocks, produits et clients (irréversible, faire une sauvegarde avant).
