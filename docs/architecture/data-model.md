# Modèle de données canonique

## Principes

Le catalogue PostgreSQL est la source de vérité de Dokja. Une ressource externe
ne fournit jamais l'identifiant primaire d'une entité canonique et son format ne
traverse jamais directement la frontière Drizzle.

```text
Provider DTO
     ↓
Provider-specific normalizer
     ↓
CanonicalSeriesInput / CanonicalReleaseCandidate
     ↓
ChapterResolver / CanonicalChapterInput
     ↓
Application service
     ↓
Concrete repository
     ↓
PostgreSQL
```

`packages/domain` définit le vocabulaire canonique sans dépendre d'un framework.
`packages/providers` définit des contrats génériques sur des DTO paramétrés.
`packages/database` possède le schéma, les relations et les opérations de
persistance. L'API NestJS orchestrera ces éléments sans exposer Drizzle aux
providers.

## Diagramme relationnel

```mermaid
erDiagram
    AUTH_USERS ||--o{ LIBRARY_ENTRIES : owns
    AUTH_USERS ||--o{ CHAPTER_PROGRESS : records
    SERIES ||--o{ SERIES_TITLES : has
    SERIES ||--o{ SERIES_SOURCES : maps_to
    SERIES ||--o{ CHAPTERS : contains
    CHAPTERS ||--o{ RELEASES : published_as
    SERIES ||--o{ LIBRARY_ENTRIES : tracked_in
    CHAPTERS ||--o{ CHAPTER_PROGRESS : read_as

    SERIES {
        uuid id PK
        varchar slug UK
        text title
        series_type type
        series_status status
        varchar original_language
        smallint publication_year
        text cover_url
        timestamptz created_at
        timestamptz updated_at
    }

    SERIES_TITLES {
        uuid id PK
        uuid series_id FK
        text title
        varchar language
        series_title_type type
        timestamptz created_at
    }

    SERIES_SOURCES {
        uuid id PK
        uuid series_id FK
        provider provider
        text external_id
        text external_url
        jsonb raw_data
        timestamptz last_synced_at
        timestamptz created_at
        timestamptz updated_at
    }

    CHAPTERS {
        uuid id PK
        uuid series_id FK
        numeric number
        varchar number_label
        numeric volume
        varchar variant
        text title
        timestamptz published_at
        timestamptz created_at
        timestamptz updated_at
    }

    RELEASES {
        uuid id PK
        uuid chapter_id FK
        provider provider
        text external_id
        jsonb groups
        date released_on
        timestamptz created_at
        timestamptz updated_at
    }

    LIBRARY_ENTRIES {
        uuid id PK
        uuid user_id FK
        uuid series_id FK
        library_status status
        timestamptz created_at
        timestamptz updated_at
    }

    CHAPTER_PROGRESS {
        uuid user_id PK,FK
        uuid chapter_id PK,FK
        timestamptz read_at
    }
```

`AUTH_USERS` représente la table Supabase existante `auth.users`. La migration
la référence mais ne la crée pas.

## Tables et contraintes

### `series`

Une œuvre canonique possède un UUID PostgreSQL, un slug unique et des enums
internes pour le type et le statut. Le titre, le slug et l'année de publication
sont validés par des contraintes `CHECK`. Le slug sert aux routes, pas aux
relations métier. Une collision doit être résolue par l'application avec un
suffixe déterministe ou court.

Les compteurs de chapitres et volumes ne sont pas dupliqués : ils seront calculés
depuis les chapitres ou ajoutés plus tard si un besoin de total éditorial distinct
est confirmé.

### `series_titles`

Le titre principal reste sur `series`. Les titres officiels supplémentaires,
romanisés et synonymes sont des lignes indépendantes avec un tag de langue BCP
47, ou `und` lorsque la langue est inconnue. L'unicité est insensible à la casse
pour une même série, langue et catégorie.

### `series_sources`

Cette table relie l'UUID interne à une ressource externe. La contrainte unique
`(provider, external_id)` est la barrière d'idempotence : deux workers concurrents
ne peuvent pas rattacher la même ressource à deux séries.

`raw_data` conserve le dernier payload JSONB utile au diagnostic et au replay du
normalizer. Il n'est ni indexé, ni exposé en lecture publique, ni utilisable comme
modèle d'interface. `last_synced_at` désigne le dernier succès, tandis que
`next_sync_at` pilote le scheduler. `last_sync_status`, `last_sync_attempt_at`,
`last_sync_error` et `consecutive_sync_failures` rendent les échecs observables
sans prétendre que la source reste fraîche. L’index
`(provider, next_sync_at)` couvre la query des sources dues.

### `chapters`

`number` utilise `numeric(12,3)` et reste une chaîne dans TypeScript. PostgreSQL
assure ainsi le tri numérique (`1`, `1.5`, `2`, `10`) sans perte de précision
JavaScript. `number_label` conserve le libellé normalisé utilisé pour l’affichage
et l’identité : `12.10` reste donc distinct de `12.1`, même si leur valeur de tri
est égale. Une contrainte vérifie que le label est décimal et cohérent avec
`number`. `volume` utilise la même stratégie numérique avec une précision plus
courte.

L'identité canonique est
`(series_id, number_label, coalesce(volume, 0), variant)`.
`variant = main` couvre le cas normal et permet de distinguer deux spéciaux
portant le même numéro sans affaiblir l'unicité. La valeur `0` est un sentinel sûr
car un volume renseigné doit être strictement positif.

Un chapitre décrit l'unité narrative suivie par l'utilisateur. Les valeurs source
non décimales ne sont pas forcées dans ce modèle : elles restent diagnostiquées
comme releases non résolues.

### `releases`

Une release est une publication externe précise et ne porte jamais la progression
utilisateur. `chapter_id` la rattache à son chapitre canonique avec suppression en
cascade. `(provider, external_id)` constitue sa barrière d’idempotence globale.

MangaUpdates fournit une liste de groupes par record : `groups` la conserve en
JSONB sans aplatir artificiellement une publication en plusieurs lignes.
`released_on` est un `date`, car le provider ne donne qu’une précision au jour.
Aucune langue n’est stockée tant que la source ne la fournit pas réellement.

### `library_entries`

Une ligne représente le statut d'une série dans la bibliothèque d'un utilisateur.
`UNIQUE(user_id, series_id)` empêche les doublons. `user_id` référence
`auth.users.id`; aucune donnée d'authentification ni aucun mot de passe n'est
dupliqué dans `public`.

### `chapter_progress`

La clé primaire composite `(user_id, chapter_id)` représente naturellement une
lecture unique. Une ligne par chapitre lu reste le modèle V1 : aucun mécanisme de
`lastReadChapter` ou d'exceptions éparses n'est anticipé.

## Enums canoniques

- `series_type` : manga, manhwa, manhua et formats explicitement prévus ;
- `series_status` : ongoing, completed, hiatus, cancelled, unknown ;
- `series_title_type` : alternative, official, romanized ;
- `library_status` : reading, planned, completed, paused, dropped ;
- `provider` : clés contrôlées des providers cités dans la feuille de route.
- `sync_status` : never synced, success ou failed.

Les valeurs sont partagées depuis `@dokja/domain` puis matérialisées en enums
PostgreSQL. Ajouter une valeur demande une petite migration explicite, sans changer
la forme des tables ni les contrats.

## Suppressions et timestamps

| Relation                         | Politique  | Raison                                                                       |
| -------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| Series → titles/sources/chapters | `CASCADE`  | Ces lignes font partie de l'agrégat catalogue.                               |
| Series → library entries         | `RESTRICT` | Évite d'effacer silencieusement une bibliothèque.                            |
| Chapter → releases               | `CASCADE`  | Une release externe n’existe pas sans son chapitre canonique.                |
| Chapter → progress               | `RESTRICT` | Force la migration explicite d'une progression avant correction destructive. |
| Auth user → library/progress     | `CASCADE`  | La suppression du compte retire ses données privées.                         |

Les dates techniques utilisent `timestamptz(3)`. `chapter_progress` n'a pas de
`updated_at` : `read_at` porte l'information utile. Aucun soft delete générique
n'est ajouté ; une politique d'archivage pourra être conçue à partir de besoins
réels.

## Transactions, concurrence et repositories

`SeriesRepository.importCanonicalSeries()` crée `series`, `series_sources` et les
titres alternatifs dans une transaction. En cas de course, la contrainte unique
sur la source choisit un gagnant ; la transaction perdante est annulée puis relit
la série déjà créée. Aucun `if (!exists) insert` n'est considéré comme une garantie.

Un repository concret suffit actuellement. Les autres repositories seront ajoutés
avec leurs premiers cas d'usage, sans interfaces, factories ou couches vides.

`ChapterRepository.syncResolvedChapters()` insère chapters et releases dans une
seule transaction. `ON CONFLICT DO NOTHING` s’appuie sur les deux contraintes
uniques ; une synchronisation concurrente relit le Chapter gagnant. La date
`published_at` peut seulement avancer vers la plus ancienne date connue. La sync
reste additive et ne supprime aucune donnée absente d’une réponse provider.

## Recherche

Des index B-tree sur `lower(series.title)` et `lower(series_titles.title)` couvrent
les recherches normalisées simples. `pg_trgm` et les index GIN ne sont pas activés
avant d'avoir les requêtes et métriques justifiant la recherche approximative.

## RLS Supabase

- `series`, `series_titles`, `chapters` et `releases` : lecture autorisée à `anon` et
  `authenticated`, aucune écriture cliente ;
- `series_sources` : RLS activée sans politique cliente, donc réservée au backend ;
- `library_entries` et `chapter_progress` : chaque utilisateur authentifié ne peut
  lire ou modifier que ses lignes via `auth.uid()` ;
- le backend/worker utilise une connexion propriétaire ou le service role, qui
  contourne RLS pour les opérations applicatives contrôlées.

`SUPABASE_SERVICE_ROLE_KEY` reste strictement serveur et ne doit jamais apparaître
dans `apps/web` ni dans une variable `NEXT_PUBLIC_*`.
