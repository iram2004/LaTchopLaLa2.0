# Audit et plan d'intégration des évolutions (08/12/2026)

## 1. Bilan de l'existant

### État mesuré avant toute modification
- Backend : `npm run lint` 0 erreur (1 avertissement ancien), `npm test` **153 tests réussis**, 5 ignorés (intégration, nécessite `RUN_INTEGRATION`).
- Frontend : `npm run lint` sans erreur, `npm run build` OK.
- En ligne : Vercel (frontend), Render (API), Neon (PostgreSQL 18).
- Attention : `backend/.env` pointe actuellement vers la base **Neon de production** (copie de l'ancien `.env` local sauvegardée).

### Backend (Express + Prisma, modules dans `backend/src/modules/`)
| Module | Routes clés | État |
|---|---|---|
| auth | register, register/partner, login, refresh, logout, me, forgot-password, reset-password | Opérationnel. L'inscription **échoue (503) et supprime le compte** si l'e-mail ne part pas. Reset par **lien** (jeton haché, 1 h, usage unique). |
| users | `/users/me`, adresses | Opérationnel, pas de page profil côté client. |
| restaurants | liste publique (filtres, recherche nom/cuisine/plat), fiche, menu, mine, création, stats | Opérationnel. Création en statut **PENDING** : invisible tant qu'un admin ne valide pas. Tri par nom uniquement. |
| menus | catégories, plats, options, photos | Opérationnel. |
| cart | panier serveur, un seul restaurant | Opérationnel. |
| orders | création (prix recalculés), liste, détail, historique, annulation, statut, recommande | Opérationnel, transitions contrôlées (`core/constants/orderStatus.js`). |
| payments | initiation, webhook HMAC idempotent, `mock/confirm`, remboursement, historique, sommes dues, réglages | Opérationnel avec interface `PaymentProvider` + adaptateur `mock`. Pas d'opérateur ni de numéro de téléphone. `PAYMENT_FAILED` est un état final. |
| deliveries | courses disponibles, acceptation (premier arrivé), statuts, code 4 chiffres, suivi | Opérationnel. |
| notifications | SSE `/notifications/stream`, liste, lu/non lu, e-mails de commande | Opérationnel (SSE non utilisé par le frontend, qui rafraîchit toutes les 5 s). |
| reviews | avis 1–5 après livraison, un par commande, moyenne recalculée | Opérationnel. |
| admin, promo, complaints, jobs | — | Opérationnels. |

### Données (Prisma, `backend/prisma/schema/`)
Order (statuts PENDING_PAYMENT → PAID → ACCEPTED → PREPARING → READY → DELIVERING/COLLECTED → DELIVERED ; PAYMENT_FAILED, CANCELLED, REFUSED, REFUNDED), Payment (INITIATED, PENDING, SUCCEEDED, FAILED, EXPIRED, PARTIALLY_REFUNDED, REFUNDED ; `externalRef` unique), Restaurant (`avgRating`, `ratingCount`, PENDING/ACTIVE/SUSPENDED), Review (unique par commande), PasswordResetToken, RefreshToken.

### Frontend (React + Vite)
Pages : accueil public, catalogue, menu, panier/validation, paiement simulé, suivi et historique de commandes, connexion/inscriptions, mot de passe oublié (lien), espaces restaurateur, livreur, admin. Après connexion, le client est renvoyé vers l'**accueil public** (`/`). Pas de page profil client. `src/mocks/restaurants.js` existe mais n'est plus importé.

## 2. Plan d'intégration (dans l'ordre demandé)

| # | Évolution | Fichiers touchés | Base de données | Risque et parade |
|---|---|---|---|---|
| 1 | Barre de recherche minimaliste | `CatalogPage.jsx`, `LandingPage.jsx` (SearchForm), `index.css` | — | Même état `query` et même appel API : fonctionnement inchangé. |
| 2 | E-mails de bienvenue par rôle | `auth/service.js`, nouveau `notifications/templates/welcome.js` | — | L'inscription ne dépend plus de l'e-mail : envoi après création, erreur journalisée, un seul envoi par compte créé. Tests adaptés. |
| 3 | Espace client connecté | nouveau `features/client/ClientHomePage.jsx`, `ProfilePage.jsx`, routes client, `roleDestinations` | — | L'accueil public reste pour les visiteurs ; aucune page supprimée. |
| 4 | Classement dynamique | `restaurants/service.js` (`sort=popular|top_rated|ranking`, `orderCount`), `reviews` (modification d'avis), carte restaurant | — (agrégats calculés) | Moyenne bayésienne + volume de commandes (formule documentée). Le tri par défaut actuel reste disponible. |
| 5 | Publication automatique | `restaurants/service.js`, `menus/service.js`, espace restaurateur | — | Publication auto si compte validé, non suspendu, au moins un plat disponible. Un restaurant **SUSPENDED** reste masqué. |
| 6 | Synchronisation commandes | nouveau hook `useLiveEvents` (SSE existant) + repli sur le rafraîchissement 5 s | — | Réutilise le SSE et les statuts existants ; aucune nouvelle dépendance. |
| 7 | Mot de passe oublié par code | `auth/service.js`, `auth/routes.js`, `AuthPages.jsx` | Migration : colonnes code haché, tentatives sur `password_reset_tokens` | L'ancien lien reste accepté pour ne rien casser. |
| 8 | Simulateur Orange Money / MTN MoMo | `payments/*` (gateways, repository), page de paiement | Migration : `phone_number`, `scenario`, statut `CANCELLED`, index | Réutilise `Payment` et le webhook interne ; scénarios désactivés en production via `PAYMENT_MODE`. |

Nouvelles variables d'environnement prévues : `PAYMENT_MODE` (MOCK/LIVE). Aucune nouvelle dépendance npm.
