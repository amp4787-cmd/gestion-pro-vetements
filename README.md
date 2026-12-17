# Gestion Pro Vêtements — version 1.2

Application mobile Expo/React Native pour achat-revente de vêtements.

## Fonctions métier
- Fiches vêtement : marque, catégorie, taille, couleur, référence, saison, fournisseur, quantité, prix d'achat et prix de vente.
- Ventes avec déduction du stock.
- Réassorts avec augmentation du stock.
- Chiffre d'affaires, coût des articles vendus, marge brute, frais et résultat estimé.
- Analyse par mois et collections printemps-été / automne-hiver.
- Import CSV de ventes, restauration JSON, exports CSV/JSON.
- Sauvegarde locale automatique.
- Écran de création de compte / connexion Supabase et synchronisation manuelle.

## Configuration cloud obligatoire
1. Créez un projet Supabase.
2. Dans SQL Editor, exécutez `supabase/schema.sql`.
3. Dans Authentication > Providers, activez Email.
4. Copiez `.env.example` vers `.env` et renseignez l'URL Supabase et la clé `anon`/publishable.
5. Redémarrez Expo après avoir renseigné `.env`.

La synchronisation cloud est déclenchée depuis Données > Compte & synchronisation cloud > Synchroniser maintenant. Le mode local fonctionne sans cloud. La stratégie actuelle est simple : à chaque synchronisation, la version distante la plus récente est récupérée si son horodatage est plus récent que le dernier horodatage local connu ; sinon les données locales sont envoyées. Évitez les modifications simultanées sur deux appareils. Une synchronisation automatique avec résolution de conflits est une évolution nécessaire avant usage intensif.

Ne placez jamais une clé `service_role` dans l'application mobile. Utilisez uniquement la clé publique anon/publishable et les politiques RLS.

## Installation / compilation
- `npm install`
- `npx expo start`
- Pour des builds installables : installer EAS CLI, exécuter `eas login`, puis `eas build:configure` et `eas build --platform android` ou `eas build --platform ios`.
- Android peut être produit en APK interne selon le profil choisi ; iOS nécessite le compte Apple Developer pour une distribution installable hors simulateur.

## Avant diffusion
Tester les parcours, les imports, les exports, la perte réseau, les sauvegardes et la restauration. Le résultat net est indicatif, pas une comptabilité certifiée. La version n'inclut pas encore les retours/échanges, les photos, le scan code-barres, les factures détaillées ni la gestion complète de TVA.
