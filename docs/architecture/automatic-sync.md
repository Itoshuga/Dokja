# Synchronisation automatique du catalogue

## Architecture

La logique Release → Chapter n’appartient ni à NestJS ni à BullMQ. Elle vit dans
`@dokja/application` et les deux processus la composent avec les mêmes packages
domain, providers et database.

```mermaid
flowchart TD
    Scheduler[Job Scheduler global] --> Due[scan-due-series]
    Due --> DB[(PostgreSQL)]
    DB -->|series_id dus| Due
    Due --> Queue[BullMQ catalog-sync]
    API[Future GET Series] -->|si stale, sans attendre le job| Queue
    Queue --> Worker[refresh-series worker]
    Worker --> Sync[SyncSeriesChaptersService]
    Sync --> MU[MangaUpdates]
    Sync --> DB
```

```text
packages/application
├── catalog/                 orchestration, fraîcheur, contrats et adapter DB
└── scheduling/              scheduler testable et demande de refresh

apps/worker/src
├── catalog-sync/queue.ts    queues, options et déduplication
├── catalog-sync/processor.ts
├── catalog-sync/scheduler.ts
├── infrastructure/redis.ts
└── main.ts                  composition et graceful shutdown
```

Le worker est indépendant de `apps/api`. Il doit tourner comme processus
long-lived avec Redis et PostgreSQL disponibles.

## Queue et déduplication

La queue métier est `catalog-sync` et son premier job est `refresh-series` :

```ts
{
  seriesId: string;
}
```

Le payload Redis est validé comme une entrée externe avec Zod avant tout accès au
provider. Le job utilise trois tentatives, un backoff exponentiel de 30 secondes
et le jitter natif BullMQ à 50 % par défaut.

La clé de déduplication simple est `refresh-series-<seriesId>`. BullMQ conserve
cette clé pendant que le job attend, est différé ou s’exécute, puis la libère à
la fin. C’est volontairement distinct d’un `jobId` stable : un ancien job terminé
conservé dans Redis ne bloque donc jamais le refresh suivant. Chaque job a un ID
unique lisible. Les succès sont conservés au plus une heure/1 000 lignes et les
échecs un jour/5 000 lignes pour l’observabilité.

Références BullMQ 6 : [déduplication](https://docs.bullmq.io/guide/jobs/deduplication),
[IDs](https://docs.bullmq.io/guide/jobs/job-ids),
[suppression automatique](https://docs.bullmq.io/guide/queues/auto-removal-of-jobs)
et [retries](https://docs.bullmq.io/guide/retrying-failing-jobs).

## Scheduler global

BullMQ 6.1.2 fournit les Job Schedulers modernes. Un seul scheduler
`catalog-sync-global-scan` produit `scan-due-series` chaque minute dans la queue
séparée `catalog-sync-scheduler`. Il n’existe aucun cron par série.

Chaque cycle exécute en PostgreSQL :

```sql
SELECT series_id
FROM series_sources
WHERE provider = 'MANGA_UPDATES'
  AND next_sync_at <= now()
ORDER BY next_sync_at
LIMIT 100;
```

La requête ne sélectionne que `series_id` et s’appuie sur l’index
`(provider, next_sync_at)`. Le cycle loggue `due`, `enqueued` et `duplicates`.
La taille du batch et la cadence sont configurables. Les sources existantes sont
étalées déterministiquement sur les 24 heures suivant la migration ; une nouvelle
source utilise `now()` et devient due rapidement.

Référence : [BullMQ Job Schedulers](https://docs.bullmq.io/guide/job-schedulers).

## Fraîcheur et tiers

`next_sync_at` est la source principale : la source est stale quand cette date est
nulle ou inférieure/égale à l’horloge courante. La V1 utilise le nombre réel de
`LibraryEntry` comme seul signal disponible et compréhensible.

| Tier      | Followers | Intervalle par défaut |
| --------- | --------- | --------------------- |
| `HOT`     | ≥ 100     | 15 minutes            |
| `WARM`    | ≥ 10      | 1 heure               |
| `COLD`    | ≥ 1       | 6 heures              |
| `DORMANT` | 0         | 24 heures             |

Les seuils et intervalles sont centralisés et surchargeables. Un jitter borné de
±10 % évite que de nombreuses sources reviennent exactement au même instant. Ces
valeurs sont des réglages V1 à ajuster avec les métriques réelles, pas une vérité
provenant de MangaUpdates.

Après un succès, la transaction Chapter/Release met à jour `last_synced_at`,
`next_sync_at`, `last_sync_status=SUCCESS`, `last_sync_attempt_at`, efface
`last_sync_error` et remet `consecutive_sync_failures` à zéro. En cas d’échec,
`last_synced_at` reste inchangé ; le worker note l’essai, l’erreur bornée, le
statut `FAILED`, incrémente le compteur et repousse `next_sync_at`. Après la
dernière tentative ou une erreur permanente, le prochain cycle est repoussé de
l’intervalle DORMANT.

## Concurrence, rate limit et erreurs

La concurrence de refresh vaut 2 par défaut. Le limiter BullMQ global démarre au
plus 2 jobs de série par minute, tous workers `catalog-sync` confondus. Une série
peut effectuer plusieurs pages HTTP ; cette protection limite donc les démarrages
de sync, tandis que le client garde son délai inter-page. MangaUpdates ne publie
pas de quota numérique : `2/minute` est une protection interne conservatrice,
configurable, et ne doit pas être présentée comme une limite officielle.

Les timeouts, indisponibilités réseau, HTTP 408/5xx et erreurs inattendues sont
retryables. Un payload invalide, une série absente, une source MangaUpdates
absente, un provider inconnu, un 404 ou une réponse non conforme deviennent des
échecs BullMQ non récupérables. Une 429 utilise `Retry-After` quand MangaUpdates
le fournit, suspend globalement la queue avec `worker.rateLimit()` puis remet le
job en attente ; sinon le backoff courant s’applique.

Référence : [rate limiting BullMQ](https://docs.bullmq.io/guide/rate-limiting).

Le limiteur compte les jobs de série démarrés, pas chaque page HTTP interne. Les
requêtes MangaUpdates ont chacune un timeout et la pagination est bornée à 20
pages par défaut. Il n’existe pas encore de timeout global enveloppant tout le job :
en ajouter un sans propager d’`AbortSignal` risquerait de laisser la sync continuer
en arrière-plan après l’échec BullMQ. Cette propagation pourra être ajoutée si les
métriques montrent des jobs anormalement longs.

## Stale-while-revalidate

`SeriesRefreshRequestService.requestSeriesRefresh(seriesId)` est le point commun
préparé pour le scheduler et une future lecture API :

```text
GET Series → lecture PostgreSQL → réponse immédiate
                            └── si next_sync_at <= now → enqueue opportuniste
```

L’enqueue attend seulement Redis, jamais l’exécution MangaUpdates. Comme aucune
route publique `GET /series/:id` n’existe encore, ce branchement n’est pas inventé
dans cette étape ; le service et sa déduplication sont testés.

## Exploitation et Upstash

Lancer localement Redis, puis le worker :

```bash
pnpm redis:up
pnpm dev:worker
```

Le shutdown `SIGINT`/`SIGTERM` ferme les deux workers, les queues, les connexions
Redis puis PostgreSQL. Les logs JSON donnent le job, la série, la tentative, le
résultat, la durée et le nombre de nouveaux chapitres. Aucun secret, payload
provider ou notification utilisateur n’est émis.

[Upstash documente BullMQ comme compatible](https://upstash.com/docs/redis/integrations/bullmq)
avec son endpoint Redis TCP/TLS. `REDIS_URL` doit donc être une URL Redis native
(`rediss://` en TLS), pas l’API REST Upstash : les commandes bloquantes ne sont
pas toutes disponibles sur REST. Upstash avertit aussi que BullMQ interroge Redis
régulièrement même sans activité, ce qui peut augmenter la facturation par
commande ; un forfait fixe est recommandé pour ce cas. Cette architecture exige
toujours un processus consommateur long-lived, y compris lorsque Redis est
serverless.
