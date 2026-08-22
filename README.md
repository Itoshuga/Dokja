# Dokja

Application mobile-first de suivi de mangas, manhwas et manhuas chapitre par
chapitre. Le dépôt contient le modèle canonique, l’intégration MangaUpdates et la
synchronisation automatique du catalogue avec BullMQ.

## Architecture

```text
apps/web             Next.js, App Router, Tailwind, shadcn/ui, TanStack Query
apps/api             API REST NestJS, santé, recherche et import de séries
apps/worker          Worker Node.js, BullMQ et connexion Redis
packages/application Services applicatifs partagés entre API et worker
packages/config      Presets TypeScript stricts partagés
packages/database    Schéma canonique, Drizzle, PostgreSQL et repositories
packages/providers   Registre, client MangaUpdates, DTO et normalizer
packages/domain      Vocabulaire et entrées canoniques sans framework
supabase/migrations  Documentation du workflow Supabase
```

Le flux de données est volontairement séparé en deux chemins :

```text
Recherche -> API -> MangaUpdates (résultats temporaires)
Import choisi -> API -> provider -> PostgreSQL
Scheduler -> PostgreSQL -> BullMQ -> worker -> service partagé -> MangaUpdates
Chapter transaction -> PostgreSQL outbox -> BullMQ -> notifications in-app -> Web Push
Next.js -> NestJS -> PostgreSQL
```

MangaUpdates alimente la base interne uniquement après un import explicite. Les
résultats de recherche ne sont jamais persistés et le frontend n’appelle jamais
le provider directement.

## Prérequis

- Node.js 22.12 ou plus récent ;
- pnpm 11 ou plus récent ;
- Docker, facultatif, pour Redis local ;
- un projet Supabase/PostgreSQL pour appliquer le schéma métier.

Les ports locaux par défaut sont : web `3000`, API `3001` et Redis `6379`.

## Installation

```bash
pnpm install
```

Copier ensuite le modèle d’environnement à la racine :

```bash
cp .env.example .env
```

Sous PowerShell :

```powershell
Copy-Item .env.example .env
```

Les valeurs par défaut permettent de lancer le web et l’API sans PostgreSQL ni
Supabase. Le worker métier requiert en revanche PostgreSQL et Redis. `DATABASE_URL`
est également exigée par les commandes Drizzle qui contactent la base.

## Développement

Lancer toutes les applications :

```bash
pnpm dev
```

Ou les lancer séparément :

```bash
pnpm dev:web
pnpm dev:api
pnpm dev:worker
```

Le worker tente de se connecter à Redis et PostgreSQL. Sa configuration seule
peut être validée sans ouvrir ces connexions avec :

```bash
pnpm --filter @dokja/worker start:check
```

## Qualité et compilation

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
```

Turborepo orchestre ces commandes et respecte les dépendances entre packages.

## API

Une fois l’API lancée :

```http
GET http://localhost:3001/health
```

Réponse attendue :

```json
{
  "status": "ok"
}
```

Le frontend utilise `NEXT_PUBLIC_API_URL` pour ce contrôle de disponibilité.

Rechercher une série sans l’écrire en base :

```http
GET http://localhost:3001/series/search?q=Solo%20Leveling&page=1&limit=25
```

Importer une série choisie à partir de son identifiant externe :

```http
POST http://localhost:3001/series/import
Content-Type: application/json

{
  "provider": "MANGA_UPDATES",
  "externalId": "11398765432"
}
```

L’import exige `DATABASE_URL` et un schéma migré. Il est idempotent sur
`(provider, external_id)` et retourne `created: false` quand la série est déjà
présente. Les détails du contrat provider, des mappings et des smoke tests sont
documentés dans
[`docs/integrations/mangaupdates.md`](docs/integrations/mangaupdates.md).

Les statuts personnels, les règles de reprise, les préférences d’alerte et les
requêtes agrégées de la Library sont documentés dans
[`docs/architecture/library-statuses.md`](docs/architecture/library-statuses.md).

La Home authentifiée, ses sections actionnables, ses limites SQL et la
coordination du cache sont documentées dans
[`docs/architecture/personalized-home.md`](docs/architecture/personalized-home.md).

Le parcours Landing → Signup → Onboarding → Home, la reprise, la progression
initiale et sa distinction avec une vraie séance de lecture sont documentés dans
[`docs/architecture/onboarding.md`](docs/architecture/onboarding.md).

La suppression définitive du compte, la réauthentification récente, les
cascades personnelles, la conservation du catalogue et les limites de rétention
sont documentées dans
[`docs/architecture/account-deletion.md`](docs/architecture/account-deletion.md).

Le flux Activity canonique, ses dates effectives, ses scopes, sa pagination et
ses garanties de performance sont documentés dans
[`docs/architecture/catalog-activity.md`](docs/architecture/catalog-activity.md).

## Redis, scheduler et worker

Avec Docker disponible :

```bash
pnpm redis:up
pnpm dev:worker
```

Le processus lance les workers `catalog-sync`, `notifications` et, lorsque VAPID
est configuré, `web-push-delivery`. Les Job Schedulers globaux scannent les
sources MangaUpdates dues, les événements outbox non traités et les deliveries
Push en attente. Pour demander manuellement un job catalogue :

```bash
pnpm --filter @dokja/worker enqueue:series SERIES_UUID
```

Arrêter les services Docker :

```bash
pnpm redis:down
```

Le job `refresh-series` ne contient que `{ seriesId }`. Il réutilise le même
`SyncSeriesChaptersService` que l’endpoint technique de l’API. La déduplication
BullMQ empêche plusieurs refreshs simultanés d’une même série, tandis que les
contraintes PostgreSQL gardent les chapitres et releases idempotents.

La découverte incrémentale de chapitres écrit un événement outbox dans la même
transaction. Le fan-out asynchrone crée une seule notification groupée par
utilisateur et synchronisation. Le backfill initial ne notifie jamais. Le modèle,
les scénarios de crash et les routes sont détaillés dans
[`docs/architecture/in-app-notifications.md`](docs/architecture/in-app-notifications.md).

La PWA minimale, le Service Worker sans cache offline, les abonnements par
appareil, VAPID et le worker de delivery sont documentés dans
[`docs/architecture/web-push-pwa.md`](docs/architecture/web-push-pwa.md).

Une instance Redis TCP compatible peut être utilisée via `REDIS_URL`. Upstash est
compatible avec BullMQ via son endpoint Redis TCP/TLS, mais pas via son client
REST pour ce worker bloquant. BullMQ interroge Redis même lorsque la queue est
calme : il faut surveiller le nombre de commandes ou choisir un forfait fixe.
Le worker est un processus long-lived ; un déploiement serverless Vercel ne le
remplace pas.

## Base de données

Le package `@dokja/database` expose `createDatabase()`, le schéma canonique et le
les repositories transactionnels de séries et chapitres. La conception détaillée, les contraintes et
le diagramme sont documentés dans
[`docs/architecture/data-model.md`](docs/architecture/data-model.md).

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:studio
```

- `db:generate` génère une migration à partir du schéma Drizzle ;
- `db:migrate` applique les migrations et requiert `DATABASE_URL` ;
- `db:studio` ouvre Drizzle Studio et requiert `DATABASE_URL`.

## Variables d’environnement

| Variable                             | Portée            | Requise maintenant                   |
| ------------------------------------ | ----------------- | ------------------------------------ |
| `API_PORT`                           | API               | Non, défaut `3001`                   |
| `WEB_ORIGIN`                         | API/CORS          | Non, défaut `http://localhost:3000`  |
| `NEXT_PUBLIC_API_URL`                | Navigateur        | Non, défaut `http://localhost:3001`  |
| `REDIS_URL`                          | Worker            | Non, défaut `redis://localhost:6379` |
| `DATABASE_URL`                       | Serveur/Drizzle   | Lors d’un accès PostgreSQL           |
| `MANGAUPDATES_API_BASE_URL`          | API/serveur       | Non, défaut officiel `/v1`           |
| `MANGAUPDATES_API_TIMEOUT_MS`        | API/serveur       | Non, défaut `8000`                   |
| `MANGAUPDATES_RELEASE_MAX_PAGES`     | API/serveur       | Non, défaut `20`                     |
| `MANGAUPDATES_RELEASE_PAGE_DELAY_MS` | API/serveur       | Non, défaut `250` ms                 |
| `SYNC_WORKER_CONCURRENCY`            | Worker            | Non, défaut `2`                      |
| `SYNC_RATE_LIMIT_MAX`                | Worker            | Non, défaut `2` jobs/fenêtre         |
| `SYNC_RATE_LIMIT_DURATION_MS`        | Worker            | Non, défaut `60000`                  |
| `SYNC_MAX_ATTEMPTS`                  | Worker            | Non, défaut `3`                      |
| `SYNC_BACKOFF_BASE_MS`               | Worker            | Non, défaut `30000`                  |
| `SYNC_SCHEDULER_INTERVAL_MS`         | Worker            | Non, défaut `60000`                  |
| `SYNC_SCHEDULER_BATCH_SIZE`          | Worker            | Non, défaut `100`                    |
| `SYNC_*_INTERVAL_MINUTES`            | API/worker        | Non, tiers `15/60/360/1440`          |
| `NOTIFICATION_FANOUT_BATCH_SIZE`     | Worker            | Non, défaut `500`                    |
| `NOTIFICATION_WORKER_CONCURRENCY`    | Worker            | Non, défaut `2`                      |
| `NOTIFICATION_MAX_ATTEMPTS`          | Worker            | Non, défaut `8`                      |
| `OUTBOX_DISPATCH_INTERVAL_MS`        | Worker            | Non, défaut `30000`                  |
| `OUTBOX_DISPATCH_BATCH_SIZE`         | Worker            | Non, défaut `100`                    |
| `WEB_PUSH_VAPID_PUBLIC_KEY`          | API/worker        | Pour activer Web Push                |
| `WEB_PUSH_VAPID_PRIVATE_KEY`         | Worker uniquement | Pour activer Web Push                |
| `WEB_PUSH_VAPID_SUBJECT`             | Worker uniquement | Pour activer Web Push                |
| `SUPABASE_URL`                       | Serveur futur     | Non                                  |
| `SUPABASE_ANON_KEY`                  | Serveur futur     | Non                                  |
| `SUPABASE_SERVICE_ROLE_KEY`          | API uniquement    | Pour supprimer un compte             |
| `NEXT_PUBLIC_SUPABASE_URL`           | Navigateur futur  | Non                                  |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`      | Navigateur futur  | Non                                  |

Ne jamais préfixer ni copier `SUPABASE_SERVICE_ROLE_KEY` dans une variable
`NEXT_PUBLIC_*`. Les fichiers `.env` sont ignorés par Git ; seul
`.env.example`, sans secret, est versionné.

La conception BullMQ, les tiers, les retries et l’exploitation sont détaillés
dans [`docs/architecture/automatic-sync.md`](docs/architecture/automatic-sync.md).

## Limites volontaires actuelles

- aucune authentification ou gestion de mot de passe maison ;
- aucun email, digest ou notification mobile native ;
- aucun cache offline ni synchronisation offline en arrière-plan ;
- aucune recherche multi-provider ;
- aucun temps réel milliseconde pour les notifications.

Les packages `ui` et `types` ne sont pas créés tant qu’aucun composant ou type
n’est réellement partagé. Les composants shadcn spécifiques au produit restent
pour l’instant dans `apps/web`.
