# Notifications in-app de nouveaux chapitres

## Flux durable

```mermaid
flowchart TD
    MU[MangaUpdates] --> Sync[SyncSeriesChaptersService]
    Sync --> Tx[Transaction PostgreSQL]
    Tx --> Chapters[(Chapters et Releases)]
    Tx --> Outbox[(outbox_events)]
    Outbox --> Dispatcher[Dispatcher périodique]
    Dispatcher --> Queue[BullMQ notifications]
    Queue --> Worker[Notification worker]
    Worker --> Library[LibraryEntries éligibles par batch]
    Library --> Notifications[(notifications)]
    Notifications --> API[NestJS API authentifiée]
    API --> Web[Next.js /notifications]
    Notifications --> PushDelivery[Web Push delivery asynchrone]
    PushDelivery --> ServiceWorker[Service Worker]
```

Le worker de notifications ne contacte jamais MangaUpdates. PostgreSQL est la
source de vérité entre la synchronisation catalogue et la génération des alertes.
Le canal Web Push facultatif est détaillé dans
[`web-push-pwa.md`](web-push-pwa.md) et ne remplace jamais cette notification.

## Backfill et découverte incrémentale

La transaction verrouille la ligne `series_sources` concernée et lit
`last_synced_at` avant de l’actualiser :

- `last_synced_at IS NULL` signifie `INITIAL_BACKFILL` : les chapitres historiques
  sont persistés, sans événement ;
- une valeur existante signifie `INCREMENTAL_SYNC` : seules les nouvelles
  identités canoniques `Chapter` insérées par la transaction sont éligibles ;
- une nouvelle `Release` ou une correction d’un chapitre existant ne crée aucun
  événement.

Une synchronisation qui découvre plusieurs chapitres écrit un unique événement
`CHAPTERS_DISCOVERED` contenant seulement leurs UUID. Le premier import `0 → N`
produit donc zéro notification, tandis qu’un passage `100 → 103` produit un seul
événement pour les chapitres 101, 102 et 103.

## Outbox, crash recovery et idempotence

`outbox_events` est écrit dans la même transaction que les chapitres. Sa clé
d’idempotence combine la série et un SHA-256 des UUID de chapitres triés. L’index
unique empêche deux événements équivalents.

Un Job Scheduler BullMQ scanne les événements dont `processed_at IS NULL` toutes
les 30 secondes. Il ajoute un job `new-chapters-<eventId>`, puis renseigne
`dispatched_at` :

- crash après le commit Chapter mais avant `queue.add()` : l’événement reste
  visible au prochain scan ;
- crash après `queue.add()` mais avant `dispatched_at` : le scan réessaie le même
  job ID ;
- crash au milieu du fan-out : le job est retryé et l’unicité
  `(user_id, event_id)` évite de dupliquer les batches déjà terminés.

`processed_at` n’est posé qu’après la fin de tous les batches. PostgreSQL garantit
l’absence de doublons ; BullMQ apporte le transport, les retries et le backoff.

## Fan-out

Les destinataires sont lus par lots de 500, configurables avec
`NOTIFICATION_FANOUT_BATCH_SIZE`. Une entrée est éligible si :

- elle existe encore pour la série ;
- `notify_new_chapters = true` ;
- `library_entries.created_at <= outbox_events.created_at`.

Le booléen est initialisé par le statut personnel (`READING` activé, les autres
désactivés) mais peut être modifié explicitement par l’utilisateur. Un statut
`PAUSED` avec override actif reste donc éligible. Une entrée ajoutée ou réajoutée
après l’événement ne reçoit rien rétroactivement. La décision ne dépend pas du
statut canonique de la série. Les règles détaillées sont documentées dans
[`library-statuses.md`](library-statuses.md).

Chaque batch charge seulement les identifiants d’entrées nécessaires, insère les
notifications en une opération puis leurs chapitres associés dans la même
transaction. Aucun UUID utilisateur n’est écrit dans les logs ; seuls les totaux
éligibles et créés sont journalisés.

## Modèle et historique

`notifications` conserve `read_at`, le type, la série courante nullable, le titre
et le slug en snapshot. `notification_chapters` conserve l’ordre, l’UUID courant
nullable et le libellé en snapshot. Une suppression future de chapitre ou de
série ne rend donc pas le message historique incohérent. La suppression d’un
utilisateur cascade naturellement ses notifications.

Les événements outbox restent référencés par les notifications afin de préserver
l’unicité. Aucune purge automatique n’est ajoutée en V1. Une politique future
pourra archiver ou supprimer ensemble les notifications expirées et leurs
événements devenus non référencés.

## API et actualisation

Toutes les routes sont authentifiées et dérivent `user_id` du bearer token :

```http
GET /notifications?page=1&limit=20
GET /notifications/unread-count
PATCH /notifications/:id/read
POST /notifications/read-all
PATCH /library/:seriesId/notifications
```

Les mises à jour ciblent toujours simultanément l’ID de notification et
l’utilisateur authentifié. Le frontend met optimistement à jour la ligne et le
badge, puis actualise naturellement au focus ; aucun polling agressif ni canal
Realtime n’est utilisé.
