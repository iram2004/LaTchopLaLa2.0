# Règles métier tranchées pour le backend (06/12/2026)

Décisions prises par le chef de projet pour les « points non précisés » d'AGENTS.md.

| Sujet | Décision | Où dans le code |
|---|---|---|
| Frais de livraison | Frais fixés par restaurant (`Restaurant.deliveryFee`), appliqués en mode livraison, 0 en retrait | `orders/service.js` |
| Alerte des livreurs | La course (`Delivery`, code à 4 chiffres) est créée et les livreurs **disponibles de la zone** sont alertés dès que la commande est « Acceptée ». La récupération (`PICKED_UP`) n'est possible que lorsque la commande est « Prête » | `orders/service.js`, `deliveries/service.js`, `notifications/orderEvents.js` |
| Zone du livreur | `User.zone` (facultatif). Un livreur sans zone voit toutes les courses ; sinon seulement celles des restaurants de sa zone (`Restaurant.deliveryZone`) | `deliveries/service.js` |
| Aucun livreur n'accepte | La course reste ouverte ; l'admin peut l'attribuer (`POST /admin/deliveries/:id/assign`, F-44) | `admin/service.js` |
| Code de livraison | 5 essais maximum ; au-delà, l'admin génère un nouveau code (`POST /admin/deliveries/:id/reset-code`), envoyé au client | `deliveries/service.js` |
| Refusée / Annulée → Remboursée | Dès que le remboursement via `PaymentProvider` réussit. En cas d'échec, la commande reste Refusée/Annulée et l'admin relance le remboursement | `payments/service.js` (`refundOrder`) |
| Retrait sur place | « Retirée » (COLLECTED) posé par le restaurateur enchaîne automatiquement « Livrée » (deux entrées d'historique, aucune étape sautée) | `orders/service.js` |
| Code promo | Vérifié et consommé (`usedCount + 1`, atomique) à la création de la commande ; remise sur le sous-total uniquement | `orders/service.js`, `cart/pricing.js` |
| Paiement à la livraison (F-35) | Réglage admin `cashOnDelivery`. La commande passe directement « Payée » (`paymentMethod = CASH`) ; le livreur confirme l'encaissement (`cashCollected: true`) au moment du code | `payments/settings.js`, `deliveries/service.js` |
| Sommes dues (F-34) | Commandes livrées de la période : le restaurant perçoit sous-total − remise ; les frais de livraison restent à la plateforme | `payments/service.js` (`getDues`) |
| Paiement simulé | `POST /payments/mock/confirm` construit et signe le webhook pour la fausse page de paiement (adaptateur `mock`, hors production) puis suit le même traitement que le vrai webhook | `payments/service.js` |
| E-mails en développement | `MAIL_TRANSPORT=log` : les e-mails sont journalisés au lieu d'être envoyés (aucun serveur SMTP requis) | `notifications/mailer.js` |
