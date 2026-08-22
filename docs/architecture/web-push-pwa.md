# PWA minimale et livraison Web Push

## Principe

La notification in-app reste la source métier. Web Push est un canal asynchrone
facultatif : une panne du push service ne peut ni annuler un sync catalogue, ni
empêcher la création de chapitres ou de notifications en base.

```mermaid
flowchart TD
    Chapter["Nouveau Chapter"] --> Notification["Notification métier groupée"]
    Notification --> DB[(PostgreSQL)]
    DB --> Delivery["notification_deliveries PENDING"]
    Delivery --> Dispatcher["Dispatcher BullMQ"]
    Dispatcher --> Job["deliver-web-push { notificationId }"]
    Job --> Worker["Push worker"]
    Worker --> Subs["push_subscriptions"]
    Subs --> PushService["Push services des navigateurs"]
    PushService --> SW["Service Worker /sw.js"]
    SW --> SystemNotification["Notification système"]
    SystemNotification --> DeepLink["Series ?chapter=UUID"]
```

## Standards et plateformes ciblées

L'implémentation s'appuie sur la
[Push API du W3C](https://www.w3.org/TR/push-api/), le
[standard Notifications WHATWG](https://notifications.spec.whatwg.org/), les
[Service Workers](https://www.w3.org/TR/service-workers/) et le
[Web App Manifest](https://www.w3.org/TR/appmanifest/). Elle suit également le
[guide PWA App Router de Next.js](https://nextjs.org/docs/app/guides/progressive-web-apps).

- Chromium desktop et Android : Push standard et promotion d'installation
  lorsque les critères Chromium sont remplis. Le bouton contextuel utilise
  `beforeinstallprompt` uniquement en progressive enhancement.
- Firefox : Push standard. L'installation reste disponible sur Android et,
  [depuis Firefox 143](https://support.mozilla.org/en-US/kb/web-apps-firefox-windows),
  Firefox pour Windows peut aussi épingler un site comme application web depuis
  son propre bouton de barre d'adresse. Ce parcours ne dépend pas de
  `beforeinstallprompt` et reste donc une amélioration fournie par le navigateur.
- Safari macOS : Web Push à partir de Safari 16 sur macOS 13 ou plus récent.
- iOS/iPadOS : depuis 16.4, le Push est disponible pour une web app ajoutée à
  l'écran d'accueil et la demande doit suivre un geste utilisateur. L'UI masque
  donc le bouton Push dans un onglet ordinaire et affiche les étapes d'ajout à
  l'écran d'accueil. Sur iOS/iPadOS 26, tout site ajouté peut s'ouvrir comme web
  app, mais le contexte Home Screen reste nécessaire au Push.

Toutes ces API nécessitent HTTPS en production. `localhost` et les adresses de
boucle locale sont les exceptions de développement prévues par le standard.
Le code utilise la détection de fonctionnalités ; l'identification iOS sert
seulement à afficher une aide contextuelle.

## PWA

`apps/web/src/app/manifest.ts` produit le manifest avec un `id` et un `scope`
stables, un lancement vers `/home`, le mode `standalone`, les couleurs du
produit et les icônes 192/512/maskable. `apps/web/public/sw.js` est enregistré
sur `/` avec `updateViaCache: "none"`.

Le Service Worker ne déclare aucun handler `fetch`, aucun cache et aucune
stratégie offline. Il gère uniquement :

- `push` : validation défensive du petit payload et `showNotification()` ;
- `notificationclick` : fermeture de la notification, navigation/focus d'une
  fenêtre Dokja existante, ou ouverture de Dokja ;
- la restriction des liens à `/series/*` et `/notifications` sur la même
  origine. Toute URL externe ou invalide retombe sur `/notifications`.

Lors du clic, le Service Worker ajoute l'UUID `notification` uniquement à un
deep link `/series/*` sûr. La page Series marque alors cette notification comme
lue via l'API authentifiée et rafraîchit le compteur in-app. Le Service Worker
ne possède aucun token ni secret et ne tente jamais lui-même cette mutation.

Le script est servi avec un type JavaScript explicite, sans cache et avec une
CSP propre au worker. Une mise à jour du frontend n'est donc pas bloquée par un
cache applicatif.

## VAPID

Trois variables serveur stables configurent Web Push :

```env
WEB_PUSH_VAPID_PUBLIC_KEY=
WEB_PUSH_VAPID_PRIVATE_KEY=
WEB_PUSH_VAPID_SUBJECT=mailto:notifications@example.com
```

Générer une paire une seule fois :

```bash
pnpm web-push:generate-keys
```

La clé publique est renvoyée au client authentifié par `GET /push/config`. La
clé privée n'est utilisée que par `apps/worker` avec `web-push` 3.6.7 et n'est
jamais intégrée au bundle Next.js ni au Service Worker. Les trois valeurs doivent
être fournies ensemble ; sans elles, l'API annonce le canal indisponible et le
worker Push ne démarre pas. Une rotation de paire rend généralement nécessaire
la recréation des abonnements existants.

## Modèle de données

`push_subscriptions` contient un abonnement par endpoint : UUID interne,
`user_id`, endpoint, clés `p256dh`/`auth`, dates de création/mise à jour et
derniers résultats techniques. L'endpoint est unique et borné à 4096 caractères.
Les clés ont des tailles bornées. La suppression d'un utilisateur cascade ses
abonnements. Aucun user-agent n'est stocké et les secrets d'abonnement ne sont
jamais journalisés.

Un utilisateur peut avoir plusieurs lignes :

```text
User
├── Desktop
├── Laptop
└── Phone
```

Chaque appareil actif reçoit une livraison indépendante. La V1 expose une
préférence compréhensible « sur cet appareil » et ne construit ni préférence
globale supplémentaire ni gestionnaire d'appareils.

`notification_deliveries` relie une notification et un abonnement avec le canal
`WEB_PUSH`, l'état `PENDING | ACCEPTED | FAILED | SKIPPED`, le nombre de tentatives
et les dates de diagnostic. L'unicité
`(notification_id, subscription_id, channel)` rend le retry contrôlé.

Les deliveries sont créées dans la même transaction que la notification métier,
uniquement pour les abonnements dont `created_at` précède l'événement. Une
activation ultérieure ne peut donc envoyer ni historique ni Push rétroactif.

## API authentifiée

```http
GET    /push/config
POST   /push/subscriptions
POST   /push/subscriptions/status
DELETE /push/subscriptions
```

Le bearer token vérifié fournit toujours `user_id`; aucun ID utilisateur n'est
accepté dans le body. Les bodies valident HTTPS, `endpoint`, `keys.p256dh` et
`keys.auth`, rejettent les propriétés inattendues et appliquent les limites de
taille.

Le POST est idempotent pour le même compte. Un endpoint déjà possédé par un
autre compte produit `409` au lieu d'être transféré. Le DELETE cible uniquement
le compte authentifié et reste idempotent.

## Permission et déconnexion

Le profil distingue :

- `unsupported` : API absente ou contexte non compatible ;
- `default` : aucune demande n'est lancée avant l'appui sur « Activer » ;
- `granted` : l'UI vérifie encore `getSubscription()` et l'ownership serveur ;
- `denied` : instructions pour les réglages, sans répétition du prompt.

L'état est revérifié au focus et au retour de visibilité pour refléter une
révocation faite dans le navigateur ou l'OS. Une permission `granted` sans
subscription propose une réactivation.

Avant logout, Dokja supprime l'endpoint côté API et appelle aussi
`PushSubscription.unsubscribe()`, puis ferme les notifications Dokja encore
visibles. Un seul de ces deux chemins suffit à empêcher de nouveaux envois. Si
les deux échouent, la déconnexion est bloquée avec une erreur explicite afin de
ne pas laisser les Push du compte A dans la session navigateur du compte B. Au
chargement du profil, un abonnement local qui n'appartient pas au compte courant
est désabonné et n'est jamais réassigné silencieusement.

## Worker, erreurs et idempotence

Un dispatcher borné scanne les notifications ayant des deliveries `PENDING` et
ajoute un job stable `deliver-web-push-<notificationId>`. Le job charge la
notification, ses chapitres et tous ses appareils, puis limite les envois réseau
simultanés. Un sync de trois chapitres donne une notification métier groupée et
un Push groupé par appareil.

- succès HTTP : delivery `ACCEPTED` ; cela signifie accepté par le push service,
  pas vu par la personne ;
- `404`/`410` : abonnement expiré supprimé, sans retry inutile ;
- `408`, `425`, `429`, `5xx` et erreurs réseau : delivery laissée `PENDING`, job
  BullMQ retryé avec backoff exponentiel ; un `Retry-After` valide est respecté
  lorsqu'il impose un délai supérieur, avec une borne défensive de 24 heures ;
- autre `4xx` : delivery `FAILED`, sans retry réseau ;
- notification déjà lue avant traitement : deliveries `SKIPPED`.

Les appareils sont traités indépendamment. Après un succès partiel, le retry ne
recharge que les deliveries encore `PENDING`, donc les appareils déjà acceptés
ne sont pas renvoyés. Comme tout protocole réseau at-least-once, un crash entre
l'acceptation distante et le commit PostgreSQL peut encore produire un doublon
rare ; le tag système par série limite son impact visuel.

Les logs contiennent seulement `notificationId`, les UUID internes et les
agrégats `subscriptions/accepted/expired/failed/transient`, jamais les endpoints
ou clés.

## Procédure de test manuel

Desktop compatible : se connecter, ouvrir Profil, activer le Push, vérifier la
ligne `push_subscriptions`, provoquer une nouvelle notification métier, vérifier
la notification système puis son lien vers la série et le chapitre.

iPhone/iPad réel : ouvrir le site HTTPS, Partager → Ajouter à l'écran d'accueil,
ouvrir Dokja depuis l'icône, Profil → Activer sur cet appareil, accepter le
prompt, fermer l'app, provoquer un nouveau chapitre et toucher la notification.
Ce scénario doit être exécuté sur appareil réel ; les tests automatisés ne
prétendent pas valider le centre de notifications de l'OS.

## Limites volontaires

- pas d'accès offline au catalogue ni au tracking ;
- pas de Background Sync ;
- pas de badge d'icône PWA en V1 ;
- pas d'endpoint de Push de test en production ;
- pas d'application mobile native, email, SMS, digest ou marketing Push.
