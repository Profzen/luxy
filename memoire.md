# LUXY — Mémoire Projet & Guide de Continuité

> **RÈGLE D’OR POUR L’AGENT** : Ce fichier est la mémoire vivante du projet **LUXY**. Il doit être **lu au début de toute nouvelle session** et **enrichi / mis à jour après chaque action significative** (nouvelle fonctionnalité, changement d’architecture, migration BDD, déploiement, correction de bug). **Ne jamais écrire de secrets/mots de passe/tokens en clair dans ce fichier** (il est versionné sur GitHub).

---

## 1. Vision & Contexte Métier
- **Nom du projet** : **LUXY**
- **Activité** : Boutique e-commerce bi-univers spécialisée dans la vente de **Montres** (horlogerie) et de **Chaussures** (sneakers & souliers).
- **Repo GitHub** : `https://github.com/Profzen/luxy` (branche `main`).
- **Production Vercel** : `https://luxy-navy.vercel.app/` (Back-office : `https://luxy-navy.vercel.app/luxy-atelier-console`, compte propriétaire verrouillé `admin@luxy.shop`).
- **Contact & Tunnel de commande WhatsApp** : `+228 92 02 67 92` (`https://wa.me/22892026792`, modifiable dans Admin → *Site & Promos*).
- **Devise** : **FCFA uniquement** (jamais en €), formaté via `src/lib/formatPrice.js`.
- **Mode d’achat actuel** : Pas encore de passerelle de paiement en ligne (carte/Mobile Money). Le client valide son panier → la commande est enregistrée dans **Lakebase Postgres** (référence `LUX-XXXXXX`) → **WhatsApp** s’ouvre automatiquement avec un message pré-rempli listant les articles, pointures, couleurs, quantités, prix en FCFA, **liens directs vers les images produits**, adresse de livraison et message personnalisé.

### Règles Permanentes Produit (à ne jamais casser)
1. **Zéro jargon technique dans l’UI** : ne jamais mentionner Neon, Postgres, Auth, Realtime, AI Gateway, Cloudinary, `localStorage`, Vercel ou noms de templates (`Karma`, `Bloom`, `CoreUI`, `Stylish`) dans le texte visible (boutique publique, admin, messages d’erreur).
2. **Devise 100% FCFA** sur toute la boutique, le panier, les packs duo, WhatsApp et l’admin.
3. **Hero** : conserver le fond diagonal `karma-banner-bg.jpg`, faire cohabiter la chaussure ET la montre détourée sur **fond 100% transparent** (sans encadré blanc ni prix).
4. **Médias** : upload direct signé vers Cloudinary (`f_auto,q_auto`, limite 10 Mo) **sans redimensionnement côté navigateur** pour l’instant (préférence explicite du propriétaire).
5. **Back-office discret** : route privée `/luxy-atelier-console` (configurable via `VITE_ADMIN_PATH`), aucun lien public vers l’admin, verrouillé au compte propriétaire `admin@luxy.shop`.
6. **Persistance double** : invité (`localStorage`) + compte client optionnel (Neon Auth + Postgres) avec confirmation de mot de passe obligatoire à l’inscription.
7. **Mémoire vivante** : enrichir `memoire.md` après chaque évolution significative.

---

## 2. Direction Artistique & Templates de Référence (STRICTEMENT RESPECTÉS)
L’interface est un assemblage fidèle de 4 templates ThemeWagon demandés par le propriétaire :

1. **Base principale Boutique (`https://preview.themewagon.com/karma/`)** :
   - Typographie : `Poppins` (`500/600/700`) + `Roboto` (`400/500`).
   - Palette : dégradé signature `#ffba00 → #ff6c00`, fond `#ffffff` & `#f9f9ff`, surfaces produit `#828bb2`, footer sombre `#222222`.
   - Navbar flottante blanche centrée (`max-width: 1170px`, sticky plein écran au scroll) + barre de recherche coulissante dégradée `#ffba00 → #ff6c00`.
   - **Hero Slider Karma** : diagonale orange/or à droite où **la chaussure Karma (`karma-shoe-hero.png`) ET la montre (`watch-cutout.png` / studio) cohabitent ensemble** avec parallaxe 3D douce au mouvement de la souris (ne jamais retirer la chaussure du hero).
   - Bandeau 4 avantages flottant, Mosaïque Catégories asymétrique, Offre Exclusive 50/50 avec compte à rebours temps réel, Offres de la semaine, Footer sombre.
2. **Animations de survol produits (`https://preview.themewagon.com/stylish/index.html` + `https://preview.themewagon.com/bloomtpl/`)** :
   - Au survol d’une carte produit : les **boutons ronds `50×50` blancs** (`Panier`, `Aperçu rapide`, `Comparer`) remontent doucement de **`15px`** en `0.3s ease-out` (sans voile sombre). Au survol de chaque cercle, il se soulève de **`-8px`** (`translate3d(0, -8px, 0)`) et passe en dégradé orange/or.
   - Cœur **Favoris** givré (`38×38`) en haut à droite inspiré de `bloomtpl`.
   - Soulignement animé sur le titre produit (`width: 0 → 100%`).
   - **Modal `Panier` centrée** (inspirée de `stylish`) : miniature, sélecteur encadré `[- 1 +]`, croix `×`, `Sous-total`, et boutons **`Continuer mes achats`** / **`Commander`** avec animation `hvr-sweep`.
   - **Pagination réelle** sur le catalogue public (`4` produits/page) et sur les tableaux Admin (`5` lignes/page).
3. **Touche 3D douce & organique (`https://preview.themewagon.com/watch/`)** :
   - Section **Atelier 3D** 3 colonnes (2 caractéristiques à gauche, scène 3D Three.js interactive au centre avec bascule `Montre 3D` / `Soulier 3D`, 2 caractéristiques à droite).
   - Image hero originale de `watch` archivée dans `public/images/watch-hero-bg.png` + détourage `public/images/watch-cutout.png`.
4. **Back-Office Administration (`https://preview.themewagon.com/coreui-react/#/dashboard`)** :
   - Sidebar sombre fixe `#212631` (`256px`, repliable à `68px`), header sticky + barre de breadcrumb, recherche `Ctrl /`, bascule thème Clair/Sombre CoreUI, 4 cartes KPI colorées (`#5856d6`, `#3399ff`, `#f9b115`, `#e55353`) avec mini-graphiques SVG, carte Activité & Répartition avec courbe SVG + barres fines `4px`, tableaux paginés Produits & Commandes.

---

## 3. Architecture Technique & Organisation des Fichiers

### Stack
- **Frontend** : React 19 + Vite 8 (`src/`), Three.js (`RoomEnvironment`), Framer Motion, Lucide React, `@neon/auth`, `@neon/realtime`, `@neon/realtime-react`.
- **Backend API** : Hono v4 (`server/app.js`), serveur local Node via `@hono/node-server` (`server/index.js`, port `3001`), adaptateur **Vercel Serverless Function** (`api/index.js`) + routage SPA/API dans `vercel.json`.
- **Base de données & Cloud** : **Neon** (Lakebase Postgres + Neon Auth + Neon Realtime + Neon AI Gateway).

### Arborescence clé
```text
g:\zen\projets\luxy\
├── api/
│   └── index.js                # Point d'entrée Vercel Serverless Function (Hono -> Node listener)
├── server/
│   ├── app.js                  # Application Hono complète (CRUD, Auth JWKS, Realtime seal, AI Gateway, uploads)
│   ├── index.js                # Serveur local Express-like via @hono/node-server (port 3001)
│   ├── schema.sql              # Schéma SQL complet Lakebase Postgres
│   └── migrate.js              # Script de migration + seed initial (utilise DATABASE_URL_UNPOOLED)
├── src/
│   ├── App.jsx                 # Routeur (/, /collection/:slug, /packs-duo, /luxy-atelier-console), Boutique, Cart/WhatsApp, Compte client, Recherche auto-complétée
│   ├── index.css               # Design system complet (Karma, Stylish animations, Bloom, CoreUI Admin, 100% responsive mobile)
│   ├── lib/
│   │   ├── neonClient.js       # Clients navigateur @neon/auth et @neon/realtime/client
│   │   ├── formatPrice.js      # Formatage global des prix en FCFA
│   │   └── colors.js           # Palette de 6 couleurs (carrés) pour Montres & Chaussures
│   └── components/
│       ├── AdminPanel.jsx      # Back-office complet (Dashboard, Produits, Packs Duo, Site & Promos CMS, Commandes, Newsletter)
│       └── OrganicSculpture3D.jsx # Scène 3D Three.js interactive (Montre 3D temps réel + Soulier 3D)
├── public/
│   ├── favicon.svg             # Logo officiel LUXY (« Onde Double Ruban », Proposition 7)
│   └── images/                 # Visuels statiques (karma-banner-bg.jpg, karma-shoe-hero.png, watch-cutout.png, studio...)
├── neon.ts                     # Infrastructure-as-Code Neon (auth, aiGateway, preview.realtime)
├── vercel.json                 # Rewrites Vercel (/api/* -> /api/index.js, /* -> /index.html)
├── .env.example                # Modèle de variables d'environnement (sans secrets)
└── memoire.md                  # Ce fichier (mémoire vivante du projet)
```

---

## 4. Infrastructure Neon & Base de Données
- **Organisation Neon** : `org-autumn-king-96130569`
- **Projet Neon** : `luxy` (`quiet-wind-47457804`) — Branche `production` (`br-small-shadow-bo72ckgf`), région `aws-us-east-2`.
- **Services actifs** :
  1. **Lakebase Postgres** : `DATABASE_URL` (pooled, pour l’app) et `DATABASE_URL_UNPOOLED` (direct, pour `npm run db:migrate`). Note technique : `cleanPgUrl()` retire le paramètre `channel_binding` avant passage à `pg` pour éviter le timeout SCRAM sur Node 22 / Windows.
  2. **Neon Auth (Managed Better Auth)** : `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `VITE_NEON_AUTH_URL`. Vérification serveur via `jose` (`EdDSA` JWKS).
  3. **Neon Realtime** : `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`, `VITE_NEON_REALTIME_URL`. Origines `http://localhost:5173` et `https://luxy-navy.vercel.app` activées ; pas de RLS sur `products`/`orders` afin que `useLiveQuery` fonctionne.
  4. **Neon AI Gateway** : `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN`. Connecté (27 modèles détectés), en attente de crédits AI Gateway sur Neon Billing (`paid_plan_required`) ; un fallback propre est actif dans l’admin.
  5. **Cloudinary (Stockage & CDN Médias)** : `cloudName: diq5m1p2u`, dossier `luxy`, variables `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL` (jamais committées). Signature SHA-1 côté serveur (`POST /api/upload/signature`) + upload direct navigateur → Cloudinary (`f_auto,q_auto`, jusqu’à 10 Mo/image).

### Tables Postgres (`server/schema.sql`)
- `products` : catalogue montres & chaussures (`category`, `price`, `old_price`, `tag`, `specs` JSONB incluant `sizes` et `colors` [max 6], `stock`, `featured`, `is_deal`, `published`).
- `duo_packs` : packs Montre + Chaussure gérés depuis l’admin (`title`, `badge`, `watch_id`, `shoe_id`, `discount_percent`, `custom_price`, `description`, `published`).
- `orders` & `order_items` : commandes clients (`order_number`, `status`, `customer_note`, `user_email`, lignes d’articles + variantes pointure/couleur).
- `media_assets` : stockage de secours en base (`BYTEA`, `GET /api/media/:id`) si Cloudinary n’est pas configuré.
- `admin_users` : liste blanche stricte des emails administrateurs (actuellement verrouillée sur `admin@luxy.shop`).
- `user_state` : panier & favoris synchronisés pour les clients connectés (`user_email`, `cart`, `wishlist`).
- `reviews`, `faqs`, `newsletter_subscribers`, `site_settings` (clé `site` : textes & images Hero, Offre Exclusive + compte à rebours, bannière Pack Duo, numéro WhatsApp).

---

## 5. Sécurité, Accès Admin & Persistance Client
- **Route secrète Back-Office** : **`/luxy-atelier-console`** (configurable via `VITE_ADMIN_PATH`). Aucun lien « Admin » n’est exposé sur la boutique publique ; `/admin` renvoie simplement sur la boutique.
- **Verrouillage Admin Unique** :
  - Tant que `admin_users` est vide (`adminCount = 0`), le premier compte créé/connecté sur `/luxy-atelier-console` réclame le rôle propriétaire via `POST /api/admin/claim-first-admin`.
  - Dès qu’un admin existe, l’inscription admin disparaît de l’interface et tout autre compte (ex. client public) reçoit **`403 Accès refusé`** sur `/luxy-atelier-console` et `/api/admin/*`.
- **Persistance publique (avec ou sans compte)** :
  - **Sans compte (Invité)** : `localStorage` (`luxy_guest_cart_v1`, `luxy_guest_wishlist_v1`, `luxy_guest_orders_v1`) conserve panier, favoris et historique sur l’appareil.
  - **Avec compte client optionnel** (icône Utilisateur dans la navbar) : connexion/inscription Neon Auth + fusion automatique du panier local + synchronisation permanente en base (`user_state` & `orders`) sur tous les appareils.

---

## 6. Commandes Utiles & Déploiement Vercel
- **Développement local** : `npm run dev` (lance API `:3001` + Vite `:5173` via `concurrently`).
- **Migration BDD** : `npm run db:migrate`
- **Build production** : `npm run build`
- **Après déploiement sur Vercel** :
  1. Copier toutes les variables de `.env.local` dans **Vercel → Settings → Environment Variables** (y compris `VITE_ADMIN_PATH` si personnalisé).
  2. Autoriser le domaine de production sur Neon :
     - `neon neon-auth domain add https://<ton-domaine>.vercel.app`
     - `neon realtime enable --allowed-origin https://<ton-domaine>.vercel.app`

---

## 7. Journal d’Avancement
- **2026-12-25** : Prototype initial Vite + React + Three.js (`OrganicSculpture3D`) + génération de 4 visuels studio montres/chaussures.
- **2026-12-30 (Matin)** : Inspection complète de `karma`, `bloomtpl`, `watch`. Initialisation Neon CLI (`neon init` + `neon deploy`), création du schéma Lakebase Postgres, seed de 6 produits, branchement de Postgres, Auth, Realtime et AI Gateway. Création du repo GitHub `Profzen/luxy`.
- **2026-12-30 (Midi)** : Préparation complète pour **Vercel** (`api/index.js`, `server/app.js`, `vercel.json`, uploads persistants `media_assets`). Refonte des cartes produits selon `stylish` + `bloomtpl` (boutons ronds `50×50` flottants `+15px`/`-8px`, cœur favoris, modal Panier centrée `hvr-sweep`, pagination publique & admin). Refonte complète du back-office sur **CoreUI React**.
- **2026-12-30 (Après-midi)** : Verrouillage strict Admin (`admin_users` premier compte unique), persistance hybride Invité (`localStorage`) + Compte client optionnel (Neon Postgres), tunnel de commande **WhatsApp (`+228 92 02 67 92`)** avec détails et liens images, changement de la route admin en `/luxy-atelier-console` (sans lien public), et création de `memoire.md`.
- **2026-12-30 (Déploiement & Identité)** : Mise en ligne Vercel (`https://luxy-navy.vercel.app/`), autorisation du domaine sur Neon Auth & Neon Realtime, initialisation et verrouillage du compte Admin propriétaire (`admin@luxy.shop`), et intégration du logo/favicon officiel LUXY (« Onde Double Ruban » — `/favicon.svg` dans l’onglet navigateur, la navbar publique et le back-office CoreUI).
- **2026-12-30 (Mobile Responsive & Pages Dédiées)** :
  - Correction complète du responsive Admin mobile : menu burger fonctionnel (tiroir latéral + backdrop), header compact sans débordement horizontal.
  - Verrouillage du scroll arrière-plan (`body.style.overflow = 'hidden'`) dès qu’une modal/tiroir est ouvert (boutique et admin).
  - Refonte mobile de la modal Aperçu Rapide (`.quickview-grid` empilé 1 colonne sur mobile) et ajustement de la hauteur du trapèze orange du Hero sur mobile.
  - Ajout d’un menu burger mobile sur la boutique publique.
  - Création des pages dédiées paginées **`/collection/:slug`** (`sneakers-souliers`, `montres-atelier`, `titane-obsidienne`, `cuirs-cousus-main`) et de la page dédiée **`/packs-duo`** (Packs Duo Montre + Chaussure à `-15%` avec choix de pointure et ajout direct au panier).
- **2026-12-30 (Hero Karma Exact & Auto-complétion Recherche)** :
  - Intégration du fond diagonal exact de Karma (`public/images/karma-banner-bg.jpg` — diagonale haut-gauche → bas-droite avec bandes blanches).
  - Suppression du cadre blanc et du prix sur la montre du Hero : `watch-cutout.png` flotte désormais sur **fond 100% transparent** avec ombre portée douce aux côtés de la chaussure Karma.
  - Ajout d’une **auto-complétion en direct** sous la barre de recherche (suggestions instantanées avec miniature, catégorie, prix, ouverture directe de l’aperçu rapide au clic et validation par `Entrée`).
- **2026-12-30 (Polish Éditorial Complet)** : Suppression de toutes les mentions techniques/développeur dans l’interface publique, l’admin et les messages d’erreur API (aucune référence visible à Neon, Postgres, Auth, Realtime, AI Gateway, localStorage, Vercel ou noms de templates — 100% langage de marque LUXY). Règle permanente : ne jamais afficher de jargon technique dans l’UI.
- **2026-12-30 (Pointures Partout + Admin CMS Complet & Packs Duo en Base)** :
  - Ajout du sélecteur de pointures compact sur **toutes** les cartes chaussures (catalogue, pages collections, Offre Exclusive, Comparateur, Aperçu Rapide, Packs Duo) pour choisir la taille avant ajout au panier.
  - Nouvelle table Postgres **`duo_packs`** + API CRUD `/api/duo-packs` + onglet Admin **« Packs Duo »** (créer, modifier, publier/brouillon, supprimer des packs Montre + Chaussure avec remise `%` ou prix fixe).
  - API `PUT /api/settings` + onglet Admin **« Site & Promos »** pour administrer de bout en bout le Hero (textes, image de fond, chaussure, montre avec upload direct), l’Offre Exclusive & compte à rebours, la bannière Pack Duo et le numéro WhatsApp — synchronisé en direct avec la boutique publique.
- **2026-12-31 (Confirmation Mot de Passe)** : Ajout du champ obligatoire « Confirmer le mot de passe » avec vérification de correspondance lors de la création de compte client (et création admin initiale).
- **2026-12-31 (Devise FCFA Globale)** : Passage complet de toute la boutique, du back-office, du panier, des packs duo et des messages WhatsApp en **FCFA** (`src/lib/formatPrice.js`) et mise à jour des prix initiaux en base en FCFA. Règle permanente : tous les prix sont toujours en **FCFA** (jamais en €).
- **2026-12-31 (Palette de 6 Couleurs sur Cartes Montres & Chaussures)** : Ajout d’une ligne de 6 carrés de couleur (`src/lib/colors.js`, `specs.colors` JSONB) directement sous les pointures sur les cartes chaussures, sous le prix sur les cartes montres, dans l’Aperçu Rapide et dans l’éditeur produit Admin. La couleur choisie suit dans le panier, les commandes et le message WhatsApp.
- **2026-12-31 (Upload Direct Signé Cloudinary)** : Branchement de **Cloudinary** (`cloudName: diq5m1p2u`, dossier `luxy`) via signature SHA-1 côté serveur (`POST /api/upload/signature`) et envoi direct navigateur → Cloudinary (`f_auto,q_auto`) sur tous les champs d’upload Admin (Produits + Hero + Offre Exclusive), avec aperçu local instantané (`URL.createObjectURL`) et contournement total de la limite 4,5 Mo de Vercel Serverless.
- **2026-12-31 (Audit & Durcissement Sécurité Complet + UX Upload Épurée)** :
  - Suppression de tous les champs texte URL inutiles à côté des uploads dans l’Admin (uniquement miniature d’aperçu + bouton d’import + blocage publication tant que l’upload est en cours).
  - **Sécurité bout-en-bout (`server/app.js` & `vercel.json`)** :
    - Recalcul autoritaire des prix côté serveur sur `POST /api/orders` (anti-manipulation de prix client, produits & packs duo).
    - Headers HTTP OWASP stricts : `Strict-Transport-Security` (HSTS preload), `Content-Security-Policy` (CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`.
    - Rate Limiting glissant par IP (120 req/min API, 12 commandes / 15 min, 10 newsletter / 15 min, 40 req/min admin, 25 req/min upload) + garde taille requête (`Content-Length`).
    - CORS strict par liste blanche exacte (plus de wildcard `*.vercel.app`).
    - JWT `EdDSA` strict (`jose`), protection admin sur `?all=1` et `/api/ai/status`, `/api/health` minimal sans fuite d’URL internes, validation/sanitisation de tous les champs & URLs d’images (`isSafeImageUrl`), gestionnaire d’erreurs global sans fuite SQL.
- **2026-12-31 (Photo Spécifique par Couleur — Synchronisation Bout-en-Bout)** :
  - Chaque couleur activée dans `specs.colors` (`{ name, hex, image_url }`) possède désormais son propre import photo direct Cloudinary dans le formulaire produit Admin (aperçu miniature par couleur, sans URL brute, validé côté serveur par `sanitizeSpecs`).
  - Sur la boutique publique (cartes produits + Aperçu Rapide), cliquer sur un carré de couleur change immédiatement l’image affichée pour la photo de cette couleur.
  - Lors de l’ajout au panier, la **photo exacte de la couleur**, la **pastille couleur + nom**, et la **pointure** (ou diamètre montre) sont enregistrés dans le panier, affichés visuellement dans la modal Panier, sauvegardés dans la commande en base et envoyés avec le lien photo exact dans WhatsApp.

---

## 8. État Actuel & Prochaines Étapes Possibles
- **En production & opérationnel** : `https://luxy-navy.vercel.app/` (boutique publique + pages dédiées Collections & Packs Duo + WhatsApp `+228 92 02 67 92`) et `https://luxy-navy.vercel.app/luxy-atelier-console` (admin verrouillé `admin@luxy.shop`, CRUD Produits, Packs Duo, Site & Promos CMS, Commandes, Newsletter, upload direct Cloudinary).
- **Idées d’évolutions futures (quand le propriétaire le demandera)** :
  1. Ajouter `loading="lazy"` et redimensionnement CDN à la volée (`w_800`) sur les vignettes quand le catalogue grandira.
  2. Ajouter des crédits Neon AI Gateway pour activer la rédaction IA générative en direct dans l’admin.
  3. Intégrer un paiement en ligne (FedaPay / PayGate / Mobile Money / Stripe) en complément du tunnel WhatsApp.
  4. Ajouter un éditeur d’Avis clients & FAQ directement dans l’admin si besoin.
