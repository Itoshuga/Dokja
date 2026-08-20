# Intégration MangaUpdates

## Périmètre

L’intégration couvre trois slices :

1. recherche, détail et import transactionnel d’une série ;
2. récupération paginée de ses releases, résolution en chapitres canoniques et
   persistance idempotente de `Chapter` et `Release` ;
3. automatisation du second flux par BullMQ, Redis et un scheduler global.

Elle ne contient aucune synchronisation massive, notification ou cron par série.

## Contrat officiel vérifié

Sources : [documentation API MangaUpdates](https://api.mangaupdates.com/v1/docs/)
et [spécification OpenAPI](https://api.mangaupdates.com/v1/docs/openapi.yaml).
Le contrat a été vérifié à nouveau le 20 août 2026, puis confronté à des réponses
réelles de l’API publique.

| Usage     | Méthode | Endpoint           | Entrée minimale                          |
| --------- | ------- | ------------------ | ---------------------------------------- |
| Recherche | `POST`  | `/series/search`   | `search`, `stype`, `page`, `perpage`     |
| Détail    | `GET`   | `/series/{id}`     | identifiant numérique dans le chemin     |
| Releases  | `POST`  | `/releases/search` | `search`, `search_type`, page, `perpage` |

Pour les releases d’une série, Dokja envoie :

```json
{
  "search": "15180124327",
  "search_type": "series",
  "page": 1,
  "perpage": 100,
  "orderby": "date",
  "asc": "desc",
  "include_metadata": false
}
```

La réponse utile est :

```text
total_hits: integer
page: integer
per_page: integer
results[].record:
  id: integer
  volume: string | null
  chapter: string | null
  groups[]:
    name: string
    group_id: integer
    url: string
  release_date: YYYY-MM-DD
  time_added: objet temporel (non utilisé comme date de publication)
```

`record.id` est l’identité externe de la publication. `chapter` et `volume` sont
des chaînes, et un même chapitre peut avoir plusieurs records ou plusieurs groupes.
Le contrat ne fournit aucune langue de release : Dokja n’en invente donc pas.
`release_date` est une date au jour, pas un instant horodaté.

La pagination expose `total_hits`, `page` et `per_page`. Le client demande 100
éléments, espace les pages de 250 ms par défaut et s’arrête au nombre de pages
annoncé. Une garde configurable limite une synchronisation à 20 pages, soit au
plus 2 000 records avec la taille demandée. Un résultat tronqué est persisté de
façon additive mais signalé par `providerPagination.truncated`.

La spécification attache `bearerAuth` à cette opération, tandis que sa description
annonce que la plupart des fonctions sont publiques. L’appel de vérification a
fonctionné sans token ; aucun secret MangaUpdates n’est configuré. La spécification
ne publie pas de quota numérique. L’Acceptable Use Policy demande crédit, cache et
espacement raisonnable : le client ajoute l’espacement inter-page ci-dessus et le
worker limite globalement les démarrages de sync. La valeur Dokja n’est pas
présentée comme un quota officiel.

## Flux Release → Chapter

```mermaid
sequenceDiagram
    participant API
    participant DB as PostgreSQL
    participant MU as MangaUpdates
    participant N as ReleaseNormalizer
    participant R as ChapterResolver

    API->>DB: Load Series + MangaUpdates SeriesSource
    DB-->>API: externalId
    API->>MU: POST /releases/search (pages bornées)
    MU-->>API: Release DTO[] validés par Zod
    API->>N: normalizeRelease(dto)
    N-->>API: CanonicalReleaseCandidate[]
    API->>R: resolve(seriesId, candidates)
    R-->>API: Chapters + Releases + diagnostics
    API->>DB: Transactional additive upsert
    DB-->>API: created / existing counts
```

```text
POST /series/:seriesId/sync-chapters
  -> UUID validé avant la DB
  -> ChapterRepository.findSeriesSource()
  -> ProviderRegistry[MANGA_UPDATES]
  -> MangaUpdatesClient.getSeriesReleases()
  -> validation Zod page par page
  -> MangaUpdatesReleaseNormalizer.normalizeRelease()
  -> ChapterResolver.resolve()
  -> ChapterRepository.syncResolvedChapters()
```

Le client reste limité à HTTP, validation, erreurs et pagination. Le normalizer ne
connaît ni Drizzle ni PostgreSQL. Le resolver ne connaît que le domaine canonique.
Le service partagé `@dokja/application` orchestre ces responsabilités et le
repository possède la transaction. L’adapter Nest et le worker appellent tous
deux ce service sans dupliquer la normalisation.

## Chapter et Release

Un `Chapter` est l’unité narrative affichée et suivie par l’utilisateur. Une
`Release` est une publication externe précise liée à ce chapitre.

```text
Chapter 25
 ├── Release 700001 / Group A
 ├── Release 700002 / Group B
 └── Release 700003 / Group C
```

Les trois publications créent un seul chapitre. Leur identité
`(provider, external_id)` reste unique en base. Les groupes sont conservés en
JSONB sous forme de liste, car l’API peut en fournir plusieurs pour un record.

## Numéros, volume et dates

Le resolver accepte uniquement la forme décimale explicite `digits[.digits]`, sans
`parseFloat`, signe ou notation exponentielle. Il conserve deux valeurs :

- `numberLabel`, libellé normalisé utilisé pour l’affichage et l’identité ;
- `number`, valeur décimale PostgreSQL utilisée pour le tri.

Les zéros initiaux sont retirés, mais les zéros fractionnaires sont conservés :
`0012.10` devient `12.10`, qui reste distinct de `12.1`. Leur valeur de tri peut
être identique ; un tie-break déterministe place le libellé le plus court d’abord.

`Extra`, `Special`, une valeur vide ou hors précision ne crée aucun chapitre
arbitraire. La release devient `unresolved` avec une raison diagnostique. Les
doublons exacts sont comptés séparément ; un même ID externe associé à deux
chapitres contradictoires est entièrement laissé non résolu.

Le volume `0` signifie « non renseigné ». Deux volumes positifs explicites pour un
même numéro restent deux identités canoniques distinctes, ce qui évite de choisir
arbitrairement l’un des deux. `publishedAt` est minuit UTC de la plus ancienne
`release_date` connue du chapitre ; chaque release conserve aussi sa date source
au format PostgreSQL `date`.

## Idempotence et concurrence

La transaction insère chaque chapitre avec `ON CONFLICT DO NOTHING`, puis relit la
ligne canonique gagnante. La contrainte unique porte sur :

```text
(series_id, number_label, coalesce(volume, 0), variant)
```

Chaque release utilise `ON CONFLICT` sur `(provider, external_id)`. Deux appels
concurrents peuvent donc calculer le même résultat, mais PostgreSQL ne conserve
qu’un ensemble. Chapter, Release et `SeriesSource.last_synced_at` sont écrits dans
la même transaction ; une erreur critique annule tout le lot. La synchronisation
est additive : aucune disparition distante ne supprime une donnée canonique.

## Endpoint et résultat

```http
POST /series/:seriesId/sync-chapters
```

Réponse abrégée :

```json
{
  "data": {
    "seriesId": "00000000-0000-4000-8000-000000000001",
    "provider": "MANGA_UPDATES",
    "receivedReleases": 3,
    "resolvedReleases": 3,
    "unresolvedReleases": 0,
    "duplicateReleases": 0,
    "chaptersDetected": 1,
    "chaptersCreated": 1,
    "chaptersExisting": 0,
    "releasesCreated": 3,
    "releasesExisting": 0,
    "syncedAt": "2026-08-20T12:00:00.000Z",
    "nextSyncAt": "2026-08-20T12:15:00.000Z",
    "syncTier": "HOT",
    "providerPagination": {
      "pagesFetched": 1,
      "perPage": 100,
      "totalItems": 3,
      "totalPages": 1,
      "truncated": false
    },
    "unresolvedDetails": [],
    "unresolvedDetailsTruncated": false
  }
}
```

Les valeurs ci-dessus illustrent le contrat. Les détails non résolus sont
limités à 20 éléments pour ne pas renvoyer un payload massif.

| Situation                               | Code API Dokja                 | HTTP |
| --------------------------------------- | ------------------------------ | ---- |
| UUID invalide                           | erreur ParseUUID Nest          | 400  |
| série absente                           | `SERIES_NOT_FOUND`             | 404  |
| source MangaUpdates absente             | `SERIES_SOURCE_MISSING`        | 409  |
| limite distante                         | `PROVIDER_RATE_LIMITED`        | 503  |
| timeout / réseau / `5xx`                | `PROVIDER_TIMEOUT/UNAVAILABLE` | 503  |
| JSON ou DTO non conforme                | `PROVIDER_RESPONSE_INVALID`    | 502  |
| base absente ou migration non appliquée | `PERSISTENCE_UNAVAILABLE`      | 503  |

## Configuration

```dotenv
MANGAUPDATES_API_BASE_URL=https://api.mangaupdates.com/v1
MANGAUPDATES_API_TIMEOUT_MS=8000
MANGAUPDATES_RELEASE_MAX_PAGES=20
MANGAUPDATES_RELEASE_PAGE_DELAY_MS=250
```

Ces variables restent exclusivement côté serveur.

## Tests et smoke test

Les tests automatisés utilisent des fixtures réalistes et un `fetch` injecté. Ils
couvrent validation, pagination, limite, timeout, `429`, `5xx`, normalisation,
résolution décimale, doublons, erreurs, rollback, idempotence et concurrence.

```bash
pnpm --filter @dokja/domain test
pnpm --filter @dokja/providers test
pnpm --filter @dokja/database test
pnpm --filter @dokja/api test
```

Smoke test persistant, uniquement avec les migrations appliquées :

```powershell
Invoke-RestMethod -Method Post `
  -Uri 'http://localhost:3001/series/SERIES_UUID/sync-chapters'
```

Le smoke test provider réel du 20 août 2026 sur Solo Leveling (`15180124327`) a
récupéré 380 releases en 4 pages non tronquées : 360 ont produit 193 chapitres,
dont 115 rassemblent plusieurs releases. Les 20 releases non résolues portent des
libellés composites ou versionnés (`180-181`, `0-130`, `145v2`, etc.) ; elles ont
été diagnostiquées sans être persistées arbitrairement. La base configurée
n’étant pas identifiée comme un environnement local/test migrable, ce smoke test
n’a effectué aucune écriture PostgreSQL.
