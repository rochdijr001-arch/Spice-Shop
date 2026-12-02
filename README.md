# Spice Store — Guide d'utilisation

Application de gestion de la boutique : caisse, stock, ventes et analyses.
Montants en dinars tunisiens (DT), poids en grammes et kilos. Le bouton **العربية** en haut de l'écran passe l'application en arabe.

## 1. Se connecter

1. Ouvrez l'adresse de l'application dans votre navigateur.
2. Entrez votre **e-mail** et votre **mot de passe**, puis **Se connecter**.
3. Pour quitter : bouton de déconnexion en bas du menu de gauche.

Il y a deux rôles :

| Rôle | Peut faire |
|---|---|
| **Propriétaire** | Tout : produits, prix, coûts, stock, ventes, analyses, paramètres |
| **Caissier** | Vendre, voir le stock, annuler ou retourner **ses propres ventes du jour**. Il ne voit ni les coûts, ni les marges, ni les analyses. |

## 2. Ajouter un produit

Page **Stock** → **Nouveau produit**.

- **Nom** en français (obligatoire) et en arabe.
- **Vendu** : *au poids* (le plus courant) ou *à l'unité* (sachet, pot : indiquez alors le poids d'une unité en grammes).
- **Prix détail** et **prix gros** : en DT **par kilo**.
- **Coût d'achat** par kilo : sert à calculer la marge. Seul le propriétaire le voit.
- **Stock minimum** : en dessous, le produit passe en alerte « Stock bas ».
- **Stock d'ouverture** : la quantité que vous avez aujourd'hui.
- **Date de péremption** : un badge apparaît 30 jours avant.

Pour modifier un produit : icône crayon sur sa ligne. Pour ne plus le proposer à la caisse : décochez **Actif** (l'historique est conservé).

## 3. Entrées, pertes et inventaire

Page **Stock** → bouton **Mouvement** sur la ligne du produit :

- **Entrée** : marchandise reçue.
- **Sortie** : marchandise retirée (hors vente).
- **Perte** : abîmé, renversé ou périmé (la raison est obligatoire).
- **Ajustement** : tapez le stock **réellement compté** ; l'écart est enregistré.

Chaque mouvement apparaît dans « Derniers mouvements de stock ». Le stock ne se modifie jamais sans laisser de trace.

## 4. Vendre (Caisse)

1. En haut : choisissez **Détail** ou **Gros**.
2. Touchez une épice, puis un poids rapide (**50 g, 100 g, 250 g, 500 g, 1 kg**) ou tapez un poids (g ou kg) et **Ajouter**.
3. Répétez pour chaque article. Le panier affiche le total ; « Stock insuffisant » s'affiche si la quantité dépasse le stock.
4. Remise éventuelle en DT, puis le paiement : **Espèces**, **Carte** ou **Crédit**.
   Pour le crédit, le nom du client est obligatoire ; le montant s'ajoute à ce qu'il doit.
5. **Valider la vente** → le reçu s'affiche → **Imprimer**.

**Retour ou annulation** : page **Historique ventes** → **Retour** ou **Annuler** sur la vente. Toutes les quantités reviennent en stock et la vente sort du chiffre d'affaires. Le bouton **Reçu** réimprime n'importe quel reçu.

## 5. Lire le tableau de bord

- **Chiffre du jour** : total encaissé aujourd'hui (ventes validées, remises déduites).
- **Marge brute du jour** : chiffre du jour moins le coût d'achat des épices vendues (propriétaire uniquement).
- **Commandes du jour** et **Produits en stock bas**.
- **Ventes de la semaine** : un bâton par jour, du lundi au dimanche.
- **Alertes de stock** : produits sous le minimum ou proches de la péremption.
- **Produits les plus vendus** : en kilos, sur 7 jours.

## 6. Analyses (propriétaire)

Choisissez la période : **Aujourd'hui**, **Cette semaine**, **Ce mois** ou **Personnalisé**. Chaque chiffre est comparé à la période précédente (flèche et %).

Les cinq montants clés sont toujours séparés :
**Chiffre d'affaires − Coût des marchandises = Marge brute − Dépenses = Bénéfice net.**

- **Ventes** : évolution, détail/gros, modes de paiement, catégories, meilleures et plus lentes ventes.
- **Profit** : compte de résultat, marge par épice, effet des remises. **Ajoutez ici vos dépenses** (loyer, électricité, salaires…) pour obtenir le bénéfice net.
- **Stock** : valeur du stock au coût, stock dormant (aucune vente depuis 30 jours), rotation, pertes.
- **Clients** : meilleurs clients, clients de gros, crédits en cours.

## 7. Paramètres (propriétaire)

- **Boutique** : nom, adresse, téléphone, matricule fiscal et message imprimés sur les reçus.
- **Équipe** : changer le rôle d'un compte ou le désactiver.
  Pour créer un compte caissier : Supabase → *Authentication* → *Users* → *Add user* (cocher *Auto Confirm User*).

---

## Installation technique (pour l'installateur)

1. Base Supabase : dans *SQL Editor*, exécuter dans l'ordre `database/001_schema.sql` puis `database/002_analytics.sql`.
2. Créer le premier compte dans *Authentication → Users* : il devient automatiquement **propriétaire**.
3. Copier `.env.example` en `.env` et renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique, jamais la clé `service_role`).
4. `npm install` puis `npm run dev` (développement) ou `npm run build` (production).

`supabase/reset_for_client.sql` efface toutes les ventes, stocks, produits et clients (irréversible, faire une sauvegarde avant).
