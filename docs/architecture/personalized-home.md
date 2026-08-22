# Home personnalisée

## Objectif et flux

La Home répond à « qu'est-ce que je peux lire maintenant ? » sans appeler un
provider ni attendre BullMQ.

```text
Next.js /home
      ↓ une requête HTTP authentifiée
GET /home
      ↓
HomeRepository
      ↓ six requêtes bornées
PostgreSQL
```

Le backend dérive toujours l'utilisateur du bearer token. Le frontend n'envoie
aucun `userId` et ne déclenche aucune synchronisation catalogue.

## Sections et limites

- **À reprendre — 5** : entrées `READING` avec au moins un chapitre non lu,
  ordonnées par `MAX(chapter_progress.read_at)` puis activité de l'entrée. Le
  chapitre ciblé est le premier trou dans l'ordre canonique existant.
- **Nouveaux chapitres — 5 séries** : découvertes canoniques incrémentales
  encore absentes de `chapter_progress`, regroupées par série. L'éligibilité
  est exactement celle du scope Activity « Pour vous » : statut `READING` ou
  override explicite `notify_new_chapters = true`.
- **À jour — 8** : entrées `READING`, série `ONGOING` ou `HIATUS`, au moins un
  chapitre et `read = total`. Une série catalogue `COMPLETED` n'est donc pas
  présentée comme simplement « à jour ».
- **Récemment lus — 5** : dernier `read_at` réel par série, en excluant les
  séries déjà fortement visibles dans À reprendre.
- **À lire — 4** : fallback récent lorsque rien ne peut être repris.

Les limites sont appliquées dans PostgreSQL. React ne charge jamais la Library
complète pour la découper ensuite.

Les statuts `PAUSED`, `PLANNED`, `COMPLETED` et `DROPPED` ne peuvent jamais
entrer dans À reprendre ou À jour. Une activité réellement récente peut rester
visible dans Récemment lus, tandis que les nouveautés suivent le booléen de
scope Activity « Pour vous » afin de respecter un éventuel override explicite.

## New n'est pas Unread

Un chapitre non lu n'est pas nécessairement nouveau. La Home ne part donc
jamais de `total - read` pour afficher une nouveauté. Elle part de la table
catalogue durable `chapter_discoveries`, produite dans la même transaction que
l'événement `CHAPTERS_DISCOVERED` incrémental. Le repository de synchronisation
n'écrit aucune découverte lors du mode `INITIAL_BACKFILL`, ce qui exclut les
centaines de chapitres historiques d'une série nouvellement importée.

Le `read_at` d'une notification n'est volontairement pas utilisé : ouvrir le
centre de notifications ne marque pas un chapitre comme traité. Une nouveauté
disparaît de la Home lorsque le chapitre correspondant est effectivement marqué
lu ou lorsque la série cesse d'être éligible au scope « Pour vous ».

## Requêtes et index

Le chargement utilise six requêtes SQL : À reprendre, À jour, nouveautés,
fallback Planned, compte Library et activité récente. Elles s'exécutent en deux
phases, car l'activité récente exclut les séries déjà retenues pour la reprise.
Chaque requête est agrégée et bornée ; aucune boucle n'émet une requête par série.

Les index existants couvrent la Library par utilisateur/statut, les chapitres
par série/ordre et les découvertes par série/date. La migration
`0006_add_home_read_activity_index.sql` ajoute uniquement
`chapter_progress(user_id, read_at)` pour l'ordre chronologique de l'activité.

Un `EXPLAIN ANALYZE` en lecture seule confirme l'utilisation de
`library_entries_user_status_updated_idx` pour À reprendre,
`chapter_progress_user_chapter_pk` pour les jointures de progression et du
nouvel index `chapter_progress_user_read_at_idx` pour l'activité récente. La
fixture d'intégration avec 500 entrées vérifie également les limites serveur et
l'absence de N+1.

## Cache frontend

TanStack Query utilise la clé `homeKeys.dashboard` avec un `staleTime` de 45
secondes. Les mutations de progression, `read through`, statut, préférence et
appartenance Library invalident la racine Home. La Series reste optimiste sur
son propre cache ; la prochaine navigation ou le prochain rendu actif recharge
alors les sections agrégées depuis PostgreSQL.

Lire une notification n'invalide pas la Home, car notification lue et chapitre
lu restent deux états différents.

La définition complète des découvertes, des dates effectives, de la pagination
et du partage avec Activity est documentée dans
[`catalog-activity.md`](catalog-activity.md).

## Progression initiale et historique

`chapter_progress.read_at` représente le dernier instant conservé pour un
chapitre actuellement marqué lu. La table `reading_activity_events` conserve en
parallèle les mutations sémantiques. Une progression importée pendant
l'onboarding porte le contexte `INITIAL_PROGRESS` et produit un unique événement
`INITIAL_PROGRESS_SET`, quel que soit le nombre de chapitres initialisés.

La section Récemment lus exclut ce contexte : déclarer avoir lu jusqu'au
chapitre 500 remplit correctement l'état courant, sans prétendre que 500
chapitres ont été lus aujourd'hui. Les futures statistiques devront elles aussi
agréger uniquement les événements utilisateur pertinents, jamais le nombre de
lignes `chapter_progress` créées lors d'une initialisation.
