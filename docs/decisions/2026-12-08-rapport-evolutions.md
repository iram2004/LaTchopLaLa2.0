# Rapport final : amélioration et finalisation de LaTchopLaLa (8 évolutions)

Date : 8 décembre 2026. Branche de travail : `version-2.0`. Aucun commit n'a été fait par l'agent.
Audit initial et plan : [2026-12-08-audit-et-plan-evolutions.md](2026-12-08-audit-et-plan-evolutions.md).

## 1. Rappel de l'audit

Avant les travaux :

- backend : lint 0 erreur et 1 avertissement ancien (`errorHandler.js`), **153 tests réussis et 5 ignorés** ;
- frontend : lint propre, build OK.

Les points de départ de chaque évolution sont détaillés dans le document d'audit.

Décisions validées par l'utilisateur :

| Sujet | Décision |
| ----- | -------- |
| Échec de paiement | La transaction passe à échouée, expirée ou annulée ; la **commande reste « En attente de paiement »** et peut être payée à nouveau. Le job existant annule plus tard les commandes jamais payées. |
| Publication | Publication automatique dès que le compte du restaurateur est validé, que le restaurant n'est pas suspendu et qu'il a au moins un plat disponible. |
| Base de développement | Base PostgreSQL locale. Neon reçoit les migrations au prochain déploiement Render (`prisma migrate deploy`). |

## 2. Fonctionnalités réalisées

| # | Évolution | Ce qui a été fait |
| - | --------- | ----------------- |
| 1 | Barre de recherche minimaliste | Une loupe et un champ « Rechercher un restaurant ou un plat », sans décor. La recherche existante (anti-rebond, filtres serveur) est conservée. Le paramètre `?cuisine=` est désormais lu à l'ouverture de la page. |
| 2 | E-mail de bienvenue par rôle | Gabarit `notifications/templates/welcome.js` : client, restaurateur, livreur ; sujet « Bienvenue sur LaTchopLaLa ! ». Voir le détail plus bas. |
| 3 | Espace client personnalisé | `/` affiche `ClientHomePage` pour un client connecté et la page d'accueil publique pour les autres. Voir le détail plus bas. |
| 4 | Classement dynamique | Tris `popular`, `top_rated` et `recommended` sur `GET /restaurants`. Chaque restaurant affiche sa note, son nombre d'avis et son nombre de commandes. Voir la méthode et les règles d'avis plus bas. |
| 5 | Publication automatique | `restaurants/publication.js`. Voir les règles plus bas. |
| 6 | Synchronisation client ↔ restaurant | Une seule connexion SSE partagée (`shared/realtime/liveEvents.js`) vers le flux existant `/notifications/stream`. Voir le détail plus bas. |
| 7 | Mot de passe oublié par code | Code à 6 chiffres valable 15 min, 5 essais, renvoi possible après 60 s. Voir le parcours et les protections plus bas. |
| 8 | Simulateur Orange Money / MTN MoMo | Passerelles `mock`, `orange` et `mtn` derrière une interface commune (`providers/mobileMoney.js`), service `mobileMoney.service.js` et page React `/paiement/:orderId`. Voir le détail plus bas. |

### 2. E-mail de bienvenue

- L'envoi est non bloquant : une panne SMTP est journalisée, sans secret ni contenu, et le compte est conservé (avant, il était supprimé avec une erreur 503).
- Un seul e-mail est envoyé par inscription.
- Les comptes partenaires sont prévenus que leur compte attend une validation.

### 3. Espace client

L'espace client contient :

- un message d'accueil ;
- des accès rapides : panier, commandes, suivi de la commande en cours et profil ;
- une recherche ;
- les catégories, issues des cuisines réelles ;
- les sections « Recommandés », « Les plus populaires » et « Les mieux notés » ;
- les plats disponibles, tirés des menus publics.

Une page `/profil` permet de modifier le nom et le téléphone, et de changer le mot de passe.

### 4. Classement dynamique

Méthode de calcul : `restaurants/ranking.js`.

- **Note pondérée (moyenne bayésienne)** : `B = v/(v+m)·R + m/(v+m)·C`.
  - `v` est le nombre d'avis du restaurant et `R` sa moyenne ;
  - `C` est la moyenne de toute la plateforme (3,5 par défaut) ;
  - `m = 5`.
  - Un restaurant noté 5/5 sur un seul avis ne passe donc pas devant un restaurant noté 4,6 sur 40 avis.
- **Popularité** : `log(1+n)/log(1+max)`, où seules comptent les commandes payées ou au-delà. Les commandes annulées, refusées, en échec ou non payées sont exclues.
- **Recommandé** : `0,6 × B/5 + 0,4 × popularité`.

Règles des avis :

- un avis seulement après livraison ;
- un seul avis par commande ;
- modification par son auteur pendant 7 jours (`PATCH /orders/:id/review`), avec recalcul de la moyenne.

### 5. Publication automatique

- Le statut est recalculé à chaque création, modification ou suppression de plat ou de catégorie.
- Il est aussi recalculé quand l'administrateur valide ou suspend le compte du restaurateur.
- Un restaurant suspendu par l'administrateur (`SUSPENDED`) n'est jamais republié automatiquement.
- Le restaurateur garde la main sur Ouvert/Fermé ; son espace explique la règle.
- Aucune donnée fictive n'est ajoutée.

### 6. Synchronisation client ↔ restaurant

- `usePolling` s'abonne à ce flux : chaque notification rafraîchit immédiatement les écrans client, restaurateur et livreur.
- Le rafraîchissement toutes les 5 s reste en secours.
- Les statuts, la vérification des transitions côté serveur et le contrôle d'accès par propriétaire ne changent pas.

### 7. Mot de passe oublié par code

Parcours : e-mail → code → nouveau mot de passe avec confirmation.

Protections :

- seul un hachage HMAC du code est stocké ;
- le code est à usage unique ;
- les sessions (refresh tokens) sont révoquées après la réinitialisation ;
- le jeton de réinitialisation passe par l'état de navigation, jamais par l'URL ;
- la réponse est identique que l'e-mail existe ou non ;
- le mot de passe n'est jamais envoyé par e-mail.

L'ancien lien de réinitialisation fonctionne toujours.

### 8. Simulateur Orange Money / MTN MoMo

Endpoints :

| Route | Rôle |
| ----- | ---- |
| `POST /payments` | Demande envoyée au téléphone, statut PENDING |
| `GET /payments/:id` | Détail |
| `GET /payments/:id/status` | Statut, avec expiration automatique après 5 min |
| `POST /payments/:id/confirm` | Le client a validé sur son téléphone : issue du scénario |
| `POST /payments/:id/cancel` | Annulation par le client |
| `GET /payments/config` | Mode, bandeau, scénarios disponibles |

Scénarios : SUCCESS, FAILED, INSUFFICIENT_BALANCE, PENDING, EXPIRED, CANCELLED.

Protections :

- le montant vient toujours de la commande ;
- pas de deuxième paiement en cours ni de paiement d'une commande déjà payée (409, aussi vérifié dans la transaction) ;
- une double confirmation est refusée (409) et n'a aucun effet ;
- le numéro doit correspondre à l'opérateur choisi ;
- aucun champ PIN n'est accepté (schéma strict) ;
- le numéro est masqué dans les réponses ;
- les scénarios sont refusés en production.

En mode `LIVE`, `orange` et `mtn` répondent 503 tant qu'aucun vrai adaptateur n'est branché ; `mock` n'existe pas en mode réel.

Le bandeau « MODE DÉMONSTRATION — AUCUN ARGENT RÉEL N'EST TRANSFÉRÉ » est affiché en mode MOCK.

Les anciennes routes `/orders/:id/payment`, `/payments/webhook` et `/payments/mock/confirm` restent en place. La réconciliation suit la même règle : un échec laisse la commande payable.

## 3. Fichiers

### Créés

- `backend/src/modules/notifications/templates/welcome.js`
- `backend/src/modules/restaurants/ranking.js`
- `backend/src/modules/restaurants/publication.js`
- `backend/src/modules/payments/providers/mobileMoney.js`
- `backend/src/modules/payments/mobileMoney.service.js`
- `backend/prisma/schema/migrations/20261207234950_password_reset_code/migration.sql`
- `backend/prisma/schema/migrations/20261207235222_payments_mobile_money/migration.sql`
- `backend/tests/notifications/welcome.test.js`
- `backend/tests/restaurants/publication.test.js`
- `backend/tests/payments/mobileMoney.test.js`
- `frontend/src/features/client/ClientHomePage.jsx`
- `frontend/src/features/client/ProfilePage.jsx`
- `frontend/src/features/orders/PaymentPage.jsx`
- `frontend/src/shared/realtime/liveEvents.js`
- `docs/decisions/2026-12-08-audit-et-plan-evolutions.md`
- `docs/decisions/2026-12-08-rapport-evolutions.md`

### Modifiés

Backend :

- `.env.example`
- `prisma/schema/payments.prisma`
- `prisma/schema/users.prisma`
- `prisma/schema/migrations/migration_lock.toml` (en-tête standard ajouté par Prisma)
- `src/config/env.js`
- `src/core/constants/paymentStatus.js`
- `src/jobs/reconcile-payments.js`
- `src/modules/admin/service.js`
- `src/modules/auth/{controller,routes,schemas,service}.js` et leurs tests
- `src/modules/menus/service.js`
- `src/modules/notifications/orderEvents.js`
- `src/modules/payments/{controller,routes,schemas,service}.js` et leurs tests
- `src/modules/restaurants/{schemas,service}.js` et leurs tests
- `src/modules/reviews/{controller,routes,schemas,service}.js`
- `tests/jobs/reconcile-payments.test.js`
- `tests/menus/menus.test.js`
- `tests/restaurants/menu.test.js`
- `tests/reviews/reviews.test.js`

Frontend :

- `app/routes/client.jsx`
- `features/auth/AuthPages.jsx`
- `features/cart/CartPage.jsx`
- `features/catalog/CatalogPage.jsx`
- `features/orders/OrderPages.jsx`
- `features/restaurateur/RestaurateurPage.jsx`
- `index.css`
- `shared/components/RestaurantCard.jsx`
- `shared/hooks/usePolling.js`
- `shared/utils/restaurants.js`

Fichiers partagés modifiés avec accord, dans le cadre du plan validé :

- `config/env.js` (`PAYMENT_MODE`) ;
- `core/constants/paymentStatus.js` (`CANCELLED`) ;
- `modules/admin` et `jobs`, zone de B : ajouts minimes, une ligne de synchronisation et la règle d'échec.

## 4. Migrations (additives, aucune donnée perdue)

1. `password_reset_code` : ajoute les colonnes `code_hash`, `code_expires_at` et `attempts` (valeur par défaut 0) à `password_reset_tokens`.
2. `payments_mobile_money` :
   - ajoute la valeur `CANCELLED` à l'enum `PaymentStatus` ;
   - ajoute les colonnes `phone_number`, `scenario`, `failure_reason`, `expires_at` et `confirmed_at` à `payments` ;
   - ajoute l'index `payments_order_id_idx`.
   - La référence de transaction unique reste la colonne existante `external_ref`, exposée sous le nom `transactionReference`. Elle n'a pas été renommée, pour éviter une migration destructive.

Les deux migrations sont appliquées sur la base locale. Pour Neon : `npx prisma migrate deploy`, exécuté automatiquement par le build Render.

## 5. Variables d'environnement

| Variable | Valeurs | Défaut | Rôle |
| -------- | ------- | ------ | ---- |
| `PAYMENT_MODE` | `MOCK` ou `LIVE` | `MOCK` | Simulateur Mobile Money ou vrais opérateurs. Les scénarios sont refusés si `NODE_ENV=production`. |

Aucune autre variable et aucune nouvelle dépendance npm.

Avec `MAIL_TRANSPORT=log`, le contenu des e-mails d'authentification (dont le code) n'est journalisé qu'en dehors de la production. En production, seul le sujet est journalisé.

## 6. Tests réellement exécutés

### Automatisés (lancés le 8 décembre 2026)

| Commande | Résultat |
| -------- | -------- |
| `backend : npm run lint` | 0 erreur, 1 avertissement ancien (`errorHandler.js`, présent avant les travaux) |
| `backend : npm test` | **25 suites réussies, 1 ignorée ; 200 tests réussis, 5 ignorés** (avant : 153) |
| `frontend : npm run lint` | propre |
| `frontend : npm run build` | OK |

Nouveaux tests notables :

- 6 scénarios × 2 opérateurs ;
- double paiement, paiement d'une commande déjà payée, double confirmation, nouvel essai après un échec, annulation, expiration ;
- accès d'un autre client, numéro d'un autre opérateur, scénarios en production, mode LIVE, refus d'un champ PIN ;
- code de réinitialisation : HMAC, renvoi après 60 s, 5 essais, usage unique ;
- publication automatique (5 cas) ;
- classement bayésien ;
- modification d'un avis ;
- e-mails de bienvenue par rôle.

Deux tests existants ont été adaptés à la décision « Rester payable » : un échec ne fait plus passer la commande à `PAYMENT_FAILED`.

### Manuels sur localhost (API et navigateur intégré, comptes de démonstration locaux)

| Parcours | Résultat observé |
| -------- | ---------------- |
| Espace client après connexion | Accueil personnalisé, catégories, 3 sections classées, « 1 avis · 2 commandes », plats disponibles ; affichage correct à 360 px |
| Barre de recherche | Loupe et texte indicatif, affichage correct à 360 px |
| 12 paiements réels par HTTP (Orange et MTN × 6 scénarios) | SUCCESS → paiement réussi et commande Payée. FAILED et INSUFFICIENT_BALANCE → paiement échoué avec motif, commande toujours en attente de paiement. PENDING → reste en attente. EXPIRED et CANCELLED → paiement expiré ou annulé, commande payable. Références `OM-…` et `MOMO-…` |
| Protections par HTTP | Deuxième paiement en cours : 409. Deuxième confirmation : 409. Commande déjà payée : 409. Mauvais opérateur : 400. Champ `pin` : 400 |
| Page de paiement (UI) | MTN avec solde insuffisant → message « Solde insuffisant » → Réessayer → réussite → commande Payée |
| Synchronisation | Flux SSE ouvert (200). Le passage à « En préparation » par le restaurateur s'affiche chez le client en **377 ms** sans recharger la page |
| Transitions | `PREPARING → COLLECTED` refusée (409). Un autre restaurateur obtient 404 sur la commande |
| Mot de passe oublié (UI) | Code reçu dans les journaux en mode log. Mauvais code → « 4 essai(s) restant(s) ». Bon code → page du nouveau mot de passe. Réutilisation du code → 400. Connexion OK avec le nouveau mot de passe |
| Publication automatique | Restaurant créé : PENDING et invisible. Premier plat disponible : ACTIVE et visible. Plat rendu indisponible : PENDING et invisible. Restaurant de test supprimé ensuite |

## 7. Ce qui reste à faire ou à surveiller

- **Neon et la production** : les 2 migrations seront appliquées au prochain déploiement Render. Ajouter `PAYMENT_MODE=MOCK` sur Render (valeur par défaut déjà MOCK).
  - Render tourne avec `NODE_ENV=production` : les **scénarios de test y sont désactivés**, conformément à la consigne. Le simulateur y donne donc toujours SUCCESS.
  - Pour une démonstration des 6 scénarios en ligne, il faudrait un environnement de recette avec `NODE_ENV` différent de `production`.
- **SSE derrière le proxy Vercel** : la réécriture `/api` peut retenir le flux. Dans ce cas, le rafraîchissement toutes les 5 s prend le relais : la synchronisation fonctionne, mais en jusqu'à 5 s au lieu d'environ 0,4 s.
- **Vrais opérateurs** : les adaptateurs LIVE Orange et MTN restent à écrire, avec identifiants et sandbox opérateur. Ils répondent 503 en attendant.
- **E-mails réels** : sans SMTP configuré (`MAIL_TRANSPORT=log`), aucun e-mail n'est réellement envoyé, ni bienvenue ni code. Il faut un SMTP en production pour que le mot de passe oublié serve aux vrais utilisateurs.
- Avertissement console ancien sans lien avec ces travaux : `fetchPriority` dans `LandingPage.jsx`.
- Le jeton d'accès SSE passe en paramètre d'URL, comme le prévoyait déjà `authenticateSse` (`EventSource` n'accepte pas d'en-tête). Il est valable 15 min.

## 8. Lancer et tester

1. Lancer le backend :

   ```powershell
   cd backend; npx prisma migrate deploy; npm run dev
   ```

2. Lancer le frontend :

   ```powershell
   cd frontend; npm run dev
   ```

3. Lancer les tests :

   ```powershell
   cd backend; npm run lint; npm test
   ```

   ```powershell
   cd frontend; npm run lint; npm run build
   ```

Scénarios manuels :

- **Espace client et classement** : connexion avec `client@latchoplala.test`, puis ouvrir `http://localhost:5173/`.
- **Paiement** :
  1. Ajouter un plat au panier.
  2. Valider la commande avec paiement en ligne.
  3. Sur la page `/paiement/:id`, choisir Orange (numéro `690000001`) ou MTN (numéro `670000001`) et un scénario.
  4. Cliquer sur « Payer », puis « J'ai validé sur mon téléphone ».
- **Mot de passe oublié** : sur `/mot-de-passe-oublie`, saisir l'e-mail ; le code apparaît dans les journaux du backend en mode log.
- **Synchronisation** : ouvrir le suivi d'une commande côté client et l'espace restaurateur dans un autre navigateur, puis changer le statut.
- **Publication** : en tant que restaurateur validé, créer un restaurant puis un plat disponible ; le restaurant apparaît dans `/restaurants`.
