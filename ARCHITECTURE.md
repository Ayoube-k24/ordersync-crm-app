# 🏗️ OrderSync CRM — Architecture & Visual Schema

## 📋 Vue d'ensemble

**OrderSync CRM** est une **application Shopify embarquée** qui agit comme un **middleware API (lecture seule)** entre une boutique Shopify et des systèmes CRM externes (HubSpot, Salesforce, Zoho, Pipedrive, etc.).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          ORDERSYNC CRM APP                                  │
│                                                                             │
│   "Pont API entre Shopify et les CRM externes"                              │
│                                                                             │
│   ┌──────────────┐    ┌──────────────────┐    ┌──────────────────────────┐  │
│   │  Admin Panel  │    │   REST API v1    │    │  Shopify GraphQL Admin  │  │
│   │  (Embedded)   │───▶│   (Middleware)   │───▶│  API (source de vérité) │  │
│   └──────────────┘    └──────────────────┘    └──────────────────────────┘  │
│          ▲                     ▲                                             │
│          │                     │                                             │
│    Marchand Shopify      CRM Externe                                        │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 🔄 Flux principal — Comment ça fonctionne

```
 ┌────────────┐          ┌──────────────────┐         ┌─────────────────────┐
 │  MARCHAND  │          │  ORDERSYNC APP   │         │  SHOPIFY STORE      │
 │  (Admin)   │          │  (Middleware)     │         │  (GraphQL Admin)    │
 └─────┬──────┘          └────────┬─────────┘         └──────────┬──────────┘
       │                          │                               │
       │  1. Installe l'app       │                               │
       │─────────────────────────▶│                               │
       │                          │  2. Auth OAuth Shopify        │
       │                          │──────────────────────────────▶│
       │                          │  3. Stocke session offline    │
       │                          │◀──────────────────────────────│
       │                          │                               │
       │  4. Crée une connexion   │                               │
       │     + génère credentials │                               │
       │─────────────────────────▶│                               │
       │                          │                               │
       │  5. Donne API Key ou     │                               │
       │     OAuth2 creds au CRM  │                               │
       │◀─────────────────────────│                               │
       │                          │                               │
       │                          │                               │

 ┌────────────┐          ┌──────────────────┐         ┌─────────────────────┐
 │  CRM       │          │  ORDERSYNC API   │         │  SHOPIFY STORE      │
 │  EXTERNE   │          │  (REST v1)       │         │  (GraphQL Admin)    │
 └─────┬──────┘          └────────┬─────────┘         └──────────┬──────────┘
       │                          │                               │
       │  6. GET /api/v1/orders   │                               │
       │  (X-Api-Key: osk_xxx)    │                               │
       │─────────────────────────▶│                               │
       │                          │  7. Vérifie auth + scopes     │
       │                          │  8. Récupère session shop     │
       │                          │                               │
       │                          │  9. GraphQL query             │
       │                          │──────────────────────────────▶│
       │                          │  10. Données brutes           │
       │                          │◀──────────────────────────────│
       │                          │                               │
       │  11. JSON normalisé      │  12. Log dans AccessLog       │
       │◀─────────────────────────│                               │
       │                          │                               │
```

---

## 🏛️ Architecture des couches

```
┌─────────────────────────────────────────────────────────────────┐
│                       COUCHE PRÉSENTATION                        │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              App Shopify Embedded (React)                │    │
│  │                                                          │    │
│  │  /app              → Dashboard (stats, endpoints, logs)  │    │
│  │  /app/connections  → Liste des connexions CRM            │    │
│  │  /app/connections/new → Génération de credentials        │    │
│  │  /app/connections/:id → Détail & gestion connexion       │    │
│  │  /app/docs         → Documentation API                   │    │
│  │  /app/logs         → Logs d'accès API                    │    │
│  │  /app/settings     → Paramètres                          │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│                       COUCHE API REST v1                         │
│                       (Lecture seule — GET)                       │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  /api/v1/shop             → Infos boutique                │  │
│  │  /api/v1/customers        → Liste clients (paginé)        │  │
│  │  /api/v1/customers/:id    → Détail client                 │  │
│  │  /api/v1/orders           → Liste commandes (paginé)      │  │
│  │  /api/v1/orders/:id       → Détail commande               │  │
│  │  /api/v1/products         → Liste produits (paginé)       │  │
│  │  /api/v1/products/:id     → Détail produit                │  │
│  │  /api/v1/inventory        → Niveaux de stock              │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  /api/oauth/authorize     → Page d'autorisation OAuth2    │  │
│  │  /api/oauth/token         → Échange code → token (POST)   │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│                    COUCHE AUTHENTIFICATION                        │
│                                                                  │
│  ┌──────────────────────────┐  ┌─────────────────────────────┐  │
│  │      API Key Auth        │  │      OAuth2 Auth             │  │
│  │                          │  │                              │  │
│  │  Header:                 │  │  Header:                     │  │
│  │  X-Api-Key: osk_xxxx    │  │  Authorization: Bearer <JWT> │  │
│  │                          │  │                              │  │
│  │  • Hash bcrypt en DB     │  │  • Authorization Code Flow   │  │
│  │  • Préfixe pour lookup   │  │  • JWT (1h) + Refresh Token  │  │
│  │  • Expiration optionnelle│  │  • Rotation des tokens       │  │
│  └──────────────────────────┘  └─────────────────────────────┘  │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  Scopes (contrôle d'accès par type de données) :          │  │
│  │                                                            │  │
│  │  read:customers  → /api/v1/customers, /api/v1/customers/:id│ │
│  │  read:orders     → /api/v1/orders, /api/v1/orders/:id     │  │
│  │  read:products   → /api/v1/products, /api/v1/products/:id │  │
│  │                    /api/v1/shop                             │  │
│  │  read:inventory  → /api/v1/inventory                       │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│                       COUCHE SERVICES                            │
│                                                                  │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────────────────┐ │
│  │ shop.server  │ │orders.server │ │ products.server          │ │
│  │              │ │              │ │                           │ │
│  │ fetchShop    │ │ fetchOrders  │ │ fetchProducts            │ │
│  │ Info()       │ │ fetchOrder   │ │ fetchProductById         │ │
│  │              │ │ ById()       │ │ flattenVariant()         │ │
│  └──────┬───────┘ └──────┬───────┘ └────────────┬────────────┘ │
│         │                │                       │              │
│  ┌──────┴────────┐ ┌─────┴──────────────────────────────────┐  │
│  │customers      │ │ inventory.server                       │  │
│  │.server        │ │                                         │  │
│  │               │ │ fetchInventoryLevels()                  │  │
│  │fetchCustomers │ │ fetchLocations()                        │  │
│  │fetchCustomer  │ │ flattenInventoryLevel()                 │  │
│  │ById()        │ │                                         │  │
│  └──────┬────────┘ └─────────────┬───────────────────────────┘ │
│         │                        │                              │
│         ▼                        ▼                              │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │            Shopify GraphQL Admin API                       │  │
│  │            (Version: 2025-10)                              │  │
│  │                                                            │  │
│  │  Chaque service :                                          │  │
│  │  1. Récupère la session offline (accessToken)              │  │
│  │  2. Envoie une requête GraphQL à Shopify                   │  │
│  │  3. Parse et normalise la réponse                          │  │
│  │  4. Retourne JSON structuré avec pagination                │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│                       COUCHE DONNÉES                             │
│                       (Prisma + SQLite)                          │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                                                            │  │
│  │  Session          → Sessions Shopify (offline/online)      │  │
│  │  CrmConnection    → Connexions CRM (nom, type, statut)    │  │
│  │  ApiKey           → Clés API (hash bcrypt, scopes)         │  │
│  │  OAuthClient      → Clients OAuth2 (clientId, secret)     │  │
│  │  OAuthToken       → Tokens OAuth2 (access + refresh)      │  │
│  │  AccessLog        → Logs d'accès API (audit)               │  │
│  │                                                            │  │
│  └───────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

---

## 🗄️ Schéma de base de données

```
┌─────────────────────┐
│      Session         │        (Gérée par Shopify SDK)
├─────────────────────┤
│ id          (PK)     │
│ shop        (String) │───────────────────────────────────────┐
│ accessToken (String) │  ← Token pour appeler Shopify API     │
│ isOnline    (Bool)   │  ← false = session offline persistante│
│ scope       (String) │                                        │
│ expires     (Date?)  │                                        │
└─────────────────────┘                                        │
                                                                │
┌──────────────────────┐                                       │
│   CrmConnection       │         (1 par intégration CRM)       │
├──────────────────────┤                                       │
│ id        (PK, UUID) │                                        │
│ name      (String)   │  ← "HubSpot Production"               │
│ type      (String)   │  ← "hubspot" | "salesforce" | ...     │
│ shop      (String)   │──── même shop que Session ─────────────┘
│ status    (String)   │  ← "active" | "inactive" | "revoked"
├──────────────────────┤
│        │    │    │   │
│        ▼    ▼    ▼   │
│  apiKeys  oauth  logs│
└──────────────────────┘
         │         │         │
         ▼         ▼         ▼
┌──────────────┐ ┌───────────────┐ ┌──────────────┐
│   ApiKey      │ │  OAuthClient   │ │  AccessLog    │
├──────────────┤ ├───────────────┤ ├──────────────┤
│ id     (PK)  │ │ id      (PK)  │ │ id     (PK)  │
│ keyHash      │ │ clientId (UQ) │ │ endpoint     │
│ keyPrefix    │ │ clientSecret  │ │ method       │
│ shop         │ │ redirectUri   │ │ status (int) │
│ scopes       │ │ shop          │ │ ip           │
│ label        │ │ scopes        │ │ userAgent    │
│ expiresAt    │ │ isActive      │ │ duration     │
│ lastUsedAt   │ │ connectionId  │ │ connectionId │
│ isActive     │ │      │        │ │ apiKeyId     │
│ connectionId │ │      ▼        │ └──────────────┘
└──────────────┘ │ ┌───────────┐ │
                  │ │OAuthToken │ │
                  │ ├───────────┤ │
                  │ │ id        │ │
                  │ │accessToken│ │
                  │ │refreshTkn │ │
                  │ │ scopes    │ │
                  │ │ expiresAt │ │
                  │ │ clientId  │ │
                  │ └───────────┘ │
                  └───────────────┘
```

---

## 🔐 Flux d'authentification

### Option A — API Key (Simple)

```
 CRM Externe                    OrderSync API                    Base de données
     │                               │                               │
     │  GET /api/v1/orders            │                               │
     │  X-Api-Key: osk_a1b2xxxx      │                               │
     │──────────────────────────────▶│                               │
     │                               │  1. Extraire préfixe (8 chars)│
     │                               │  2. Chercher candidats par    │
     │                               │     préfixe + isActive=true   │
     │                               │─────────────────────────────▶│
     │                               │  3. bcrypt.compare() chaque   │
     │                               │◀─────────────────────────────│
     │                               │                               │
     │                               │  4. Vérifier expiration       │
     │                               │  5. Vérifier connexion active │
     │                               │  6. Vérifier scope            │
     │                               │     "read:orders" ✓           │
     │                               │                               │
     │                               │  7. Update lastUsedAt         │
     │                               │─────────────────────────────▶│
     │                               │                               │
     │  200 OK { data: [...] }       │                               │
     │◀──────────────────────────────│                               │
```

### Option B — OAuth2 (Authorization Code Flow)

```
 CRM Externe             OrderSync App              Marchand            DB
     │                        │                        │                 │
     │  1. Redirect user to:  │                        │                 │
     │  /api/oauth/authorize  │                        │                 │
     │  ?client_id=osc_xxx    │                        │                 │
     │  &redirect_uri=...     │                        │                 │
     │  &response_type=code   │                        │                 │
     │───────────────────────▶│                        │                 │
     │                        │  2. Affiche page       │                 │
     │                        │     d'autorisation     │                 │
     │                        │───────────────────────▶│                 │
     │                        │                        │                 │
     │                        │  3. Marchand approuve  │                 │
     │                        │◀───────────────────────│                 │
     │                        │                        │                 │
     │  4. Redirect vers      │                        │                 │
     │  redirect_uri?code=xxx │                        │                 │
     │◀───────────────────────│                        │                 │
     │                        │                        │                 │
     │  5. POST /api/oauth/   │                        │                 │
     │     token               │                        │                 │
     │  { grant_type:          │                        │                 │
     │    authorization_code,  │                        │                 │
     │    code, client_id,     │                        │                 │
     │    client_secret,       │                        │                 │
     │    redirect_uri }       │                        │                 │
     │───────────────────────▶│                        │                 │
     │                        │  6. Valide code +      │                 │
     │                        │     secret             │                 │
     │                        │  7. Génère JWT (1h)    │                 │
     │                        │     + refresh token    │                 │
     │                        │───────────────────────────────────────▶│
     │                        │  8. Stocke tokens      │                 │
     │  { access_token,       │                        │                 │
     │    refresh_token,      │                        │                 │
     │    expires_in: 3600 }  │                        │                 │
     │◀───────────────────────│                        │                 │
     │                        │                        │                 │
     │  9. GET /api/v1/orders │                        │                 │
     │  Authorization: Bearer │                        │                 │
     │  <JWT>                 │                        │                 │
     │───────────────────────▶│                        │                 │
     │                        │  10. jwt.verify()      │                 │
     │                        │  11. Vérifie token     │                 │
     │                        │      actif en DB       │                 │
     │  200 OK                │                        │                 │
     │◀───────────────────────│                        │                 │
```

---

## 📁 Structure des fichiers

```
ordersync-crm-app/
│
├── app/
│   ├── shopify.server.ts          ← Configuration Shopify SDK
│   ├── db.server.ts               ← Instance Prisma (singleton)
│   │
│   ├── lib/
│   │   ├── api-auth.server.ts     ← 🔑 Auth middleware (API Key + OAuth2 Bearer)
│   │   │                             • authenticateApiRequest()
│   │   │                             • requireScope()
│   │   │                             • getShopSession()
│   │   │                             • generateApiKey()
│   │   │                             • generateOAuthCredentials()
│   │   │                             • generateAccessToken() (JWT)
│   │   │                             • handleApiError()
│   │   │                             • logAccess() → AccessLog
│   │   │
│   │   └── oauth.server.ts        ← 🔒 OAuth2 Authorization Code Flow
│   │                                 • validateAuthorizationRequest()
│   │                                 • generateAuthorizationCode()
│   │                                 • exchangeCodeForTokens()
│   │                                 • refreshAccessToken()
│   │
│   ├── services/                   ← 📡 Couche d'accès Shopify GraphQL
│   │   ├── shop.server.ts          ← fetchShopInfo()
│   │   ├── customers.server.ts     ← fetchCustomers() + fetchCustomerById()
│   │   ├── orders.server.ts        ← fetchOrders() + fetchOrderById()
│   │   ├── products.server.ts      ← fetchProducts() + fetchProductById()
│   │   └── inventory.server.ts     ← fetchInventoryLevels() + fetchLocations()
│   │
│   └── routes/
│       │
│       ├── ─── ADMIN PANEL (Embedded App) ───
│       │   app.tsx                  ← Layout principal + navigation
│       │   app._index.tsx           ← Dashboard (stats, endpoints, activité)
│       │   app.connections._index   ← Liste des connexions CRM
│       │   app.connections.new      ← Formulaire de création
│       │   app.connections.$id      ← Détail & gestion d'une connexion
│       │   app.docs.tsx             ← Documentation API
│       │   app.logs.tsx             ← Logs d'accès
│       │   app.settings.tsx         ← Paramètres
│       │
│       ├── ─── REST API v1 (Pour les CRM) ───
│       │   api.v1.shop.tsx          ← GET /api/v1/shop
│       │   api.v1.customers.tsx     ← GET /api/v1/customers
│       │   api.v1.customers.$id     ← GET /api/v1/customers/:id
│       │   api.v1.orders.tsx        ← GET /api/v1/orders
│       │   api.v1.orders.$id        ← GET /api/v1/orders/:id
│       │   api.v1.products.tsx      ← GET /api/v1/products
│       │   api.v1.products.$id      ← GET /api/v1/products/:id
│       │   api.v1.inventory.tsx     ← GET /api/v1/inventory
│       │
│       ├── ─── OAUTH2 ENDPOINTS ───
│       │   api.oauth.authorize.tsx  ← GET (page) + POST (approve)
│       │   api.oauth.token.tsx      ← POST (code→token, refresh)
│       │
│       ├── ─── AUTH SHOPIFY ───
│       │   auth.login/route.tsx     ← Login Shopify
│       │   auth.$.tsx               ← Auth callback
│       │
│       └── ─── WEBHOOKS ───
│           webhooks.app.uninstalled      ← App désinstallée
│           webhooks.app.scopes_update    ← Scopes mis à jour
│           webhooks.customers.data_req   ← RGPD: demande données
│           webhooks.customers.redact     ← RGPD: suppression client
│           webhooks.shop.redact          ← RGPD: suppression shop
│
├── prisma/
│   ├── schema.prisma              ← Schéma DB (6 modèles)
│   └── dev.sqlite                 ← Base SQLite locale
│
├── shopify.app.toml               ← Config Shopify CLI
├── package.json                   ← React Router 7 + Prisma + Shopify SDK
└── Dockerfile                     ← Déploiement container
```

---

## ⚡ Cycle de vie d'une requête API

```
                    ┌──────────────────────────────────────────┐
                    │  CRM envoie : GET /api/v1/customers      │
                    │  Header: X-Api-Key: osk_a1b2c3d4...      │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  Route: api.v1.customers.tsx (loader)     │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  authenticateApiRequest(request)          │
                    │  ├─ Vérifie méthode = GET                │
                    │  ├─ Essaie API Key (X-Api-Key header)    │
                    │  │  ├─ Cherche par préfixe               │
                    │  │  ├─ bcrypt.compare()                  │
                    │  │  ├─ Vérifie expiration                │
                    │  │  └─ Vérifie connexion active          │
                    │  └─ Ou essaie Bearer token (JWT)         │
                    │     ├─ jwt.verify()                      │
                    │     └─ Vérifie token en DB               │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  requireScope(auth, "read:customers")    │
                    │  └─ 403 si scope manquant                │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  fetchCustomers({ shop, limit, cursor }) │
                    │  ├─ getShopSession(shop)                 │
                    │  │  └─ Récupère accessToken Shopify      │
                    │  ├─ GraphQL POST vers Shopify Admin API  │
                    │  │  customers(first, after, query) {...}  │
                    │  └─ Normalise & pagine la réponse        │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  logAccess() → AccessLog en DB            │
                    │  (endpoint, method, status, IP, durée)    │
                    └──────────────────┬───────────────────────┘
                                       │
                                       ▼
                    ┌──────────────────────────────────────────┐
                    │  Réponse JSON :                           │
                    │  {                                        │
                    │    "data": [ ... clients ... ],           │
                    │    "pagination": {                        │
                    │      "hasNextPage": true,                 │
                    │      "endCursor": "eyJ..."                │
                    │    },                                     │
                    │    "meta": { "limit": 50 }               │
                    │  }                                        │
                    └──────────────────────────────────────────┘
```

---

## 🛡️ Sécurité — Résumé

```
┌─────────────────────────────────────────────────────────────┐
│                    MESURES DE SÉCURITÉ                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ✅ Lecture seule (GET uniquement)                            │
│     → Aucune modification des données Shopify                │
│                                                              │
│  ✅ API Keys hashées (bcrypt, salt 12)                       │
│     → Seul le préfixe est stocké en clair                    │
│                                                              │
│  ✅ OAuth2 secrets hashés (bcrypt)                           │
│     → Le client_secret n'est jamais stocké en clair          │
│                                                              │
│  ✅ JWT avec expiration (1 heure)                            │
│     → Rotation via refresh_token                             │
│                                                              │
│  ✅ Scopes granulaires                                       │
│     → Chaque endpoint vérifie le scope requis                │
│                                                              │
│  ✅ Logging complet (AccessLog)                              │
│     → IP, User-Agent, durée, statut, connexion               │
│                                                              │
│  ✅ Pas de fuite d'erreurs internes                          │
│     → handleApiError() masque les détails techniques          │
│                                                              │
│  ✅ Authorization codes à usage unique (10 min TTL)          │
│                                                              │
│  ✅ Connexions désactivables / révocables                    │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

---

## 🧩 Stack technique

```
┌──────────────────┬──────────────────────────────────────────┐
│ Catégorie         │ Technologie                              │
├──────────────────┼──────────────────────────────────────────┤
│ Framework         │ React Router 7 (Remix successor)         │
│ UI                │ Shopify App Bridge + Polaris Components   │
│ Runtime           │ Node.js >= 20.19                         │
│ Langage           │ TypeScript                               │
│ ORM               │ Prisma 6                                 │
│ Base de données   │ SQLite (dev) → migrable vers PostgreSQL  │
│ Auth CRM          │ bcryptjs + jsonwebtoken (JWT)            │
│ Auth Shopify      │ @shopify/shopify-app-react-router        │
│ API Shopify       │ GraphQL Admin API (v2025-10)             │
│ Build             │ Vite 6                                   │
│ Déploiement       │ Docker + Shopify CLI                     │
│ IDs uniques       │ UUID v4                                  │
└──────────────────┴──────────────────────────────────────────┘
```

---

## 🔗 Relations entre composants

```
                         ┌──────────────┐
                         │   Marchand    │
                         │   Shopify     │
                         └──────┬───────┘
                                │ installe & configure
                                ▼
┌───────────────────────────────────────────────────────────────┐
│                     ADMIN PANEL (Embedded)                      │
│                                                                │
│   Dashboard ◄──── Connections ◄──── New Connection              │
│       │               │                   │                    │
│       │               │                   ├── Nom + Type CRM   │
│       │               │                   ├── Méthode auth     │
│       │               │                   ├── Scopes           │
│       │               │                   └── Expiration       │
│       │               │                                        │
│       │               ▼                                        │
│       │         Connection Detail                              │
│       │          ├── Gérer API Keys (générer/révoquer)         │
│       │          ├── Gérer OAuth Clients (générer/révoquer)    │
│       │          └── Voir activité récente                     │
│       │                                                        │
│       ├── Stats globales (connexions, requêtes, taux succès)   │
│       ├── Endpoints disponibles                                │
│       └── Activité récente                                     │
│                                                                │
│   Docs ──── Logs ──── Settings                                 │
└───────────────────────────────────────────────────────────────┘
                                │
                    génère credentials
                                │
                                ▼
              ┌─────────────────────────────────┐
              │  Credentials → données au CRM    │
              │                                  │
              │  API Key: osk_a1b2c3d4e5f6...   │
              │  --- OU ---                      │
              │  Client ID: osc_xxx              │
              │  Client Secret: oss_xxx          │
              │  Redirect URI: https://crm/cb    │
              └────────────────┬────────────────┘
                               │
                               ▼
              ┌─────────────────────────────────┐
              │         CRM EXTERNE              │
              │  (HubSpot, Salesforce, Zoho...)  │
              │                                  │
              │  Appelle REST API v1 :           │
              │  GET /api/v1/customers            │
              │  GET /api/v1/orders               │
              │  GET /api/v1/products             │
              │  GET /api/v1/inventory            │
              │  GET /api/v1/shop                 │
              └────────────────┬────────────────┘
                               │
                       Middleware OrderSync
                               │
                               ▼
              ┌─────────────────────────────────┐
              │    SHOPIFY GRAPHQL ADMIN API      │
              │                                  │
              │  La source de vérité des données  │
              │  (customers, orders, products,    │
              │   inventory, shop info)           │
              └─────────────────────────────────┘
```

---

## 📊 Résumé des endpoints API

| Méthode | Endpoint | Scope requis | Description |
|---------|----------|-------------|-------------|
| `GET` | `/api/v1/shop` | `read:products` | Informations de la boutique |
| `GET` | `/api/v1/customers` | `read:customers` | Liste paginée des clients |
| `GET` | `/api/v1/customers/:id` | `read:customers` | Détail d'un client |
| `GET` | `/api/v1/orders` | `read:orders` | Liste paginée des commandes |
| `GET` | `/api/v1/orders/:id` | `read:orders` | Détail d'une commande |
| `GET` | `/api/v1/products` | `read:products` | Liste paginée des produits |
| `GET` | `/api/v1/products/:id` | `read:products` | Détail d'un produit |
| `GET` | `/api/v1/inventory` | `read:inventory` | Niveaux de stock par emplacement |
| `GET` | `/api/oauth/authorize` | — | Page d'autorisation OAuth2 |
| `POST` | `/api/oauth/token` | — | Échange code/refresh → token |

### Paramètres de requête (listes)

| Paramètre | Type | Défaut | Description |
|-----------|------|--------|-------------|
| `limit` | `int` | `50` | Nombre d'éléments (1-250) |
| `cursor` | `string` | — | Curseur de pagination |
| `query` | `string` | — | Filtre Shopify (syntaxe Shopify) |
