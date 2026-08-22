# Activité canonique du catalogue

## Définition d'une nouveauté

La page `/activity` expose les chapitres canoniques réellement découverts par
une synchronisation incrémentale. Elle ne lit ni les lignes provider de
`releases`, ni les notifications d'un utilisateur. Une même entrée
`Chapter` ne peut donc produire qu'une seule ligne dans `chapter_discoveries`,
même si plusieurs releases ou sources externes pointent vers elle.

Le mode `INITIAL_BACKFILL` ne crée aucune découverte. Importer une série avec
500 chapitres historiques ne remplit ainsi ni Activity ni la section Nouveaux
chapitres de la Home. Seuls les chapitres absents du catalogue avant une
synchronisation `INCREMENTAL` sont enregistrés.

## Dates et précision

Chaque découverte conserve deux instants :

- `discovered_at` : instant précis où Dokja a observé le chapitre ;
- `activity_at` : date effective utilisée pour trier et regrouper le flux ;
- `date_source` : `PUBLISHED` si le provider fournit une date de publication,
  sinon `DISCOVERED`.

La règle est donc `publishedAt ?? discoveredAt`. MangaUpdates fournit une date
de jour, normalisée à minuit UTC : l'interface affiche « Date de publication »
sans inventer d'heure. Pour `DISCOVERED`, l'heure locale peut être affichée. Le
frontend groupe une date `PUBLISHED` par son jour ISO afin qu'un changement de
fuseau ne déplace jamais cette date provider au jour précédent.

## Écriture durable et isolation

`ChapterRepository` écrit les nouveaux chapitres, l'événement outbox
`CHAPTERS_DISCOVERED` et leurs lignes `chapter_discoveries` dans la même
transaction. `chapter_id` est unique et `batch_id` rattache toutes les
découvertes d'une synchronisation au même lot. Une correction ultérieure qui
apporte une date de publication plus ancienne met à jour la date effective sans
créer une seconde découverte.

La table active RLS mais n'accorde aucune lecture directe aux rôles clients.
Elle est lue par l'API serveur authentifiée ; aucun `userId` n'est accepté dans
la query string et l'identité vient exclusivement du bearer token.

## Contrat de lecture

`GET /activity` accepte :

- `scope=following|all`, avec `following` par défaut ;
- `type=MANGA|MANHWA|MANHUA` facultatif ;
- `limit` entre 10 et 50, 20 par défaut ;
- un curseur opaque `cursor`.

« Pour vous » retient une série lorsque son statut personnel est `READING` ou
que `notify_new_chapters` a été explicitement activé. Il joint la progression
du seul utilisateur authentifié et retourne l'état lu des chapitres. « Tous »
retourne l'activité du catalogue local, sans état personnel et sans dépendre de
la Library.

Une carte agrège les chapitres d'une même série qui partagent `batch_id`,
`activity_at` et `date_source`. Des dates de publication matériellement
différentes restent donc séparées, même si elles ont été découvertes dans le
même lot. Les chapitres sont toujours triés dans l'ordre canonique.

## Pagination et performances

La pagination est keyset, jamais par offset. Son ordre total est :

```text
activity_at DESC, batch_id DESC, date_source DESC, series_id DESC
```

Le curseur base64url encode ces quatre valeurs et est validé avant toute
requête. L'index `chapter_discoveries_activity_cursor_idx` suit exactement cet
ordre ; `chapter_discoveries_series_activity_idx` sert le scope personnel.

Le test PostgreSQL conditionnel `RUN_ACTIVITY_SCALE_TESTS=true` crée, dans une
transaction annulée, 10 000 séries et 100 000 découvertes. Il valide les deux
scopes, le filtre de type, deux pages consécutives sans doublon ni saut, un
budget de cinq secondes et les index choisis par `EXPLAIN (ANALYZE, BUFFERS)`.
Sur la fixture de référence, la paire de requêtes repository prend environ
471 ms ; le plan « Tous » retourne 21 groupes en environ 1,8 ms via l'index de
curseur, et le cas personnel extrême où l'utilisateur suit les 10 000 séries
prend environ 208 ms.

## Home et cache frontend

La section Nouveaux chapitres de la Home appelle le même `ActivityRepository`
avec `scope=FOLLOWING`, `unreadOnly=true` et une limite de cinq séries. Son lien
« Voir tout » mène à `/activity?scope=following`. Lire une notification ne fait
pas disparaître une découverte : seul l'état canonique du chapitre le fait.

TanStack Query utilise une infinite query, un `staleTime` de 60 secondes, un
rechargement au retour de focus et un `IntersectionObserver` complété par un
bouton accessible. Les mutations de progression, lecture groupée, statut,
préférence et appartenance Library invalident `activityKeys.all`.
