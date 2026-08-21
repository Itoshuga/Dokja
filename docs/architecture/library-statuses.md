# Statuts de la bibliothèque

La bibliothèque personnelle organise la lecture sans posséder la progression.
`chapter_progress` reste donc intact lors d’un changement de statut ou d’un
retrait de la Library.

| Statut      | Continue Reading                  | Notifications par défaut | Progression conservée |
| ----------- | --------------------------------- | ------------------------ | --------------------- |
| `READING`   | Oui, si un chapitre non lu existe | Oui                      | Oui                   |
| `PLANNED`   | Non                               | Non                      | Oui                   |
| `PAUSED`    | Non                               | Non                      | Oui                   |
| `COMPLETED` | Non                               | Non                      | Oui                   |
| `DROPPED`   | Non                               | Non                      | Oui                   |

Le statut personnel `LibraryEntry.status` est indépendant du statut catalogue
`Series.status`. Une série catalogue en cours peut donc être terminée ou
abandonnée par un utilisateur.

## Règles automatiques

- `Add to Library` crée une entrée `PLANNED`, sans alerte. Un ajout avec statut
  explicite reste supporté par l’API.
- Lire directement un chapitre d’une série absente l’ajoute en `READING`.
- Le premier chapitre lu d’une entrée `PLANNED` la fait passer en `READING` et
  active les alertes.
- Lire une entrée `PAUSED`, `COMPLETED` ou `DROPPED` ne change pas son statut.
- Aucun passage automatique vers `COMPLETED` n’est effectué.
- Un nouveau chapitre ne change jamais le statut personnel. Une entrée
  `READING` à jour redevient simplement éligible à `Continue Reading`.

```mermaid
stateDiagram-v2
    [*] --> PLANNED: Add to Library
    PLANNED --> READING: Premier chapitre lu
    READING --> PAUSED
    PAUSED --> READING
    READING --> COMPLETED
    READING --> DROPPED
    DROPPED --> READING
    COMPLETED --> READING
```

Toutes les transitions restent volontairement possibles par action explicite.

## Continue Reading

Une série apparaît uniquement si son entrée est `READING` et si le nombre de
chapitres disponibles est supérieur au nombre de chapitres lus. Le chapitre
proposé est le premier non lu selon l’ordre canonique, même si la progression
contient des trous. Ainsi `1 ✓, 2 ✓, 3 ○, 4 ✓` reprend au chapitre 3, avec une
progression de 3/4. Une série `READING` à 0/N commence au premier chapitre. Une
série N/N reste visible dans le filtre Reading comme « À jour », mais sort de la
section de reprise jusqu’à la découverte d’un nouveau chapitre.

## Notifications

La V1 conserve `notify_new_chapters` comme booléen obligatoire. Il représente la
préférence effective : `READING` initialise le champ à `true`, tous les autres
statuts à `false`. Un changement de statut réapplique ce défaut ; l’utilisateur
peut ensuite l’outrepasser explicitement, y compris sur une entrée `PAUSED` ou
`PLANNED`. Le fan-out se fonde uniquement sur ce booléen effectif, ce qui permet
l’override sans dupliquer la règle métier dans le worker. Le choix explicite
n’est pas conservé lors d’un changement de statut ultérieur ; une préférence
tri-état pourra être introduite si ce besoin apparaît.

## API et requêtes

- `GET /library?status=READING&q=solo&sort=RECENTLY_READ&page=1&limit=24`
- `POST /library` avec `{ seriesId, status? }`
- `PATCH /library/:seriesId` avec `{ status }`
- `PATCH /library/:seriesId/notifications` avec `{ enabled }`
- `DELETE /library/:seriesId`

La liste est paginée. Les agrégats `COUNT(chapters)`,
`COUNT(chapter_progress)`, `MAX(chapter_progress.read_at)` et
`MAX(chapters.created_at)` calculent respectivement total, lecture, activité
récente et mise à jour catalogue. Une requête `DISTINCT ON` résout ensuite le
premier chapitre non lu pour toutes les séries de la page et de Continue Reading
en une fois. Les compteurs, la sélection de reprise et la page utilisent ainsi
un nombre fixe de requêtes, sans N+1.

## Migration

`0004_advance_library_statuses.sql` change seulement les valeurs par défaut des
nouvelles entrées (`PLANNED`, alertes `false`) et ajoute les index des tris. Les
entrées historiques restent `READING` : elles représentaient les séries déjà
suivies avant l’introduction de l’UX de classement.
