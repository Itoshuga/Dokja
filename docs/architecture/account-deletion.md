# Suppression définitive d’un compte

## Contrat

`DELETE /me` supprime synchroniquement le compte authentifié et toutes les
données personnelles actives contrôlées par Dokja. Le client ne fournit jamais
de `userId`. Une réponse `204 No Content` signifie que l’API Admin Supabase a
confirmé le hard delete, ou qu’une requête concurrente avait déjà supprimé le
même compte.

La suppression est réservée à une session email/mot de passe dont
`amr.method = password` date de moins de dix minutes. L’interface obtient cette
session fraîche avec `signInWithPassword` directement auprès de Supabase. Le mot
de passe ne transite jamais par l’API métier.

## Matrice des données

| Ressource                                          | Emplacement        | Propriété                       | Comportement                                                                |
| -------------------------------------------------- | ------------------ | ------------------------------- | --------------------------------------------------------------------------- |
| Utilisateur, identités, sessions et refresh tokens | Supabase Auth      | Personnelle                     | Hard delete via `auth.admin.deleteUser(userId, false)`                      |
| `user_profiles`                                    | PostgreSQL         | Personnelle                     | Cascade directe depuis `auth.users`; inclut onboarding                      |
| `library_entries`                                  | PostgreSQL         | Personnelle                     | Cascade directe; inclut statut et préférence `notify_new_chapters`          |
| `chapter_progress`                                 | PostgreSQL         | Personnelle                     | Cascade directe                                                             |
| `reading_activity_events`                          | PostgreSQL         | Personnelle                     | Cascade directe                                                             |
| `notifications`                                    | PostgreSQL         | Personnelle                     | Cascade directe                                                             |
| `notification_chapters`                            | PostgreSQL         | Personnelle indirecte           | Cascade depuis `notifications`                                              |
| `push_subscriptions`                               | PostgreSQL         | Personnelle                     | Cascade directe; endpoint et clés Push compris                              |
| `notification_deliveries`                          | PostgreSQL         | Personnelle indirecte           | Cascade depuis notification et abonnement                                   |
| Cache TanStack Query                               | Mémoire navigateur | Personnelle                     | `queryClient.clear()` après succès                                          |
| Étape d’onboarding                                 | `localStorage`     | Personnelle                     | Suppression ciblée de `dokja:onboarding-step`                               |
| Abonnement Push courant                            | Navigateur         | Personnelle                     | `PushSubscription.unsubscribe()` en best effort pendant la requête          |
| Notifications visibles courantes                   | Service Worker     | Personnelle                     | Fermées en best effort                                                      |
| `series`, `series_titles`, `series_sources`        | PostgreSQL         | Catalogue partagé               | Conservées                                                                  |
| `chapters`, `releases`                             | PostgreSQL         | Catalogue partagé               | Conservés                                                                   |
| `chapter_discoveries` (`CatalogActivity`)          | PostgreSQL         | Catalogue partagé               | Conservées                                                                  |
| `outbox_events`                                    | PostgreSQL         | Événements catalogue            | Conservés                                                                   |
| Jobs `refresh-series`                              | Redis/BullMQ       | Catalogue partagé               | Conservés                                                                   |
| Jobs de fan-out par `eventId`                      | Redis/BullMQ       | Catalogue partagé               | Conservés; l’utilisateur absent n’est plus éligible                         |
| Jobs Push par `notificationId`                     | Redis/BullMQ       | Référence personnelle indirecte | Conservés sans scan Redis; deviennent un no-op si la notification a disparu |

Aucun avatar, upload, export, bucket Supabase Storage, IndexedDB, cache de
réponses du Service Worker, analytics ou Sentry n’existe actuellement dans le
repository. Il n’y a donc rien à purger dans ces catégories.

## Orchestration réelle

```mermaid
flowchart TD
    User[Utilisateur authentifié] --> Confirm[Mot de passe + saisie DELETE]
    Confirm --> Reauth[Supabase signInWithPassword]
    Reauth --> Endpoint[DELETE /me avec le JWT frais]
    Endpoint --> Verify[Signature JWT + existence Auth + AMR inférieur à 10 min]
    Verify --> Service[DeleteAccountService]
    Service --> Admin[Supabase Admin hard delete]
    Admin --> Auth[(auth.users, identities, sessions)]
    Admin --> Cascades[(Cascades PostgreSQL personnelles)]
    Cascades --> Done[204 No Content]
    Done --> Local[Cache local, Push local, sign out]
    Local --> Landing[Landing]
```

Ordre exact :

1. L’utilisateur saisit son mot de passe et `DELETE`.
2. Le navigateur appelle `signInWithPassword` et reçoit une nouvelle session.
3. Il démarre en best effort le désabonnement Push de l’appareil courant.
4. `DELETE /me` présente le nouveau JWT.
5. le guard NestJS vérifie la signature avec `getClaims`, puis confirme auprès
   de Supabase Auth avec `getUser` que l’utilisateur existe encore.
6. `DeleteAccountService` vérifie la dernière entrée `password` de `amr`, sans
   considérer `iat` ni `token_refresh` comme une réauthentification.
7. le gateway serveur appelle `auth.admin.deleteUser(userId, false)` avec la clé
   service role.
8. Supabase supprime `auth.users`; PostgreSQL exécute dans cette suppression les
   cascades personnelles directes et indirectes.
9. l’API ne répond `204` qu’après confirmation de l’Admin API.
10. le navigateur purge le cache Query et la clé d’onboarding, se déconnecte
    localement, puis remplace l’historique par la Landing.

Cette stratégie est préférable à un nettoyage manuel préalable : il n’existe
qu’un seul point de commit côté Supabase/PostgreSQL. Si une contrainte ou une
cascade échoue, la suppression de `auth.users` échoue aussi et aucun succès
n’est renvoyé. Il n’y a pas de Storage ou autre ressource externe indispensable
qui imposerait une saga ou un état `DELETION_IN_PROGRESS`.

## Foreign keys et performance

Toutes les FK `user_id` personnelles pointent directement vers
`auth.users.id ON DELETE CASCADE`. Les enfants indirects pointent vers
`notifications` ou `push_subscriptions` avec la même politique. Les relations
vers le catalogue utilisent au contraire `RESTRICT` ou `SET NULL` selon leur
sémantique ; une suppression de compte ne se propage donc jamais vers une série
ou un chapitre.

Les chemins de cascade sont indexés par une PK, un index unique dont `user_id`
est le premier champ, ou un index dédié. La suppression reste set-based, sans
boucle ligne par ligne, y compris pour de gros historiques.

## Sessions et appareils

Le hard delete Auth supprime les sessions et empêche la création de nouveaux
access tokens. Un JWT déjà émis reste toutefois stateless jusqu’à son expiration
selon Supabase. Dokja ferme cette fenêtre sur ses routes protégées : le guard API
et le proxy Next.js appellent `getUser`, qui échoue dès que l’utilisateur Auth a
disparu. Un autre onglet ou appareil est donc rejeté lors de sa prochaine
requête/navigation, même si son cookie ou son `localStorage` ne peut pas être
effacé à distance.

Le `signOut({ scope: "local" })` du navigateur courant efface la session locale
et diffuse autant que possible l’événement Auth aux autres onglets. Les autres
navigateurs ne peuvent pas recevoir un appel JavaScript distant à
`PushSubscription.unsubscribe()`, mais leurs endpoints ont disparu de la base :
aucun nouveau Push Dokja ne leur sera envoyé.

## Redis, Push et systèmes externes

Les jobs ne contiennent aucun `userId` ni `subscriptionId` :

- synchronisation catalogue : `{ seriesId }`, toujours conservée ;
- fan-out notification : `{ eventId }`, recharge les Library entries encore
  présentes ;
- delivery Push : `{ notificationId }`, recharge la notification et retourne
  immédiatement un résultat vide si elle a été supprimée.

Un scan Redis pour retirer d’anciens jobs serait coûteux et n’améliorerait pas
la garantie principale, qui est la vérification de l’existence des ressources
au moment du traitement.

Les autres systèmes réellement contactés sont MangaUpdates (catalogue partagé)
et les fournisseurs Web Push (seulement lors d’un envoi). Aucun mécanisme du
repository ne permet de rétracter un Push déjà livré, et l’application ne
prétend pas le faire. Les logs worker ne contiennent que des identifiants
techniques d’événement/notification et des compteurs, sans email, token, mot de
passe ou secrets Push.

## Idempotence et erreurs

Le bouton final est désactivé pendant la requête et protégé par un verrou en
mémoire. Côté serveur, un retour Admin `404/user_not_found` est accepté comme le
résultat idempotent d’une suppression concurrente. Toute autre erreur Admin
retourne `503` et le dialogue reste ouvert. Le frontend ne conditionne jamais
la suppression serveur au résultat du nettoyage Push local.

Une perte réseau après le commit serveur mais avant la réception du `204` reste
un cas distribué impossible à distinguer côté navigateur. Le compte est alors
bien supprimé et la prochaine vérification Auth échoue ; aucune donnée n’est
recréée.

## Sauvegardes et rétention

La fonctionnalité garantit le hard delete des données **actives** contrôlées par
Dokja. Le repository ne définit ni ne permet d’inspecter la politique de backup
du projet Supabase ou de l’hébergeur. Il ne promet donc pas l’effacement
instantané de chaque copie physique : la rétention et l’expiration des backups
doivent être vérifiées dans le contrat et la configuration de l’environnement
Supabase réellement déployé. Aucune exception de conservation légale n’est
implémentée dans Dokja aujourd’hui.

## Configuration et références

`SUPABASE_SERVICE_ROLE_KEY` est lue uniquement par l’API. Elle ne doit jamais
être préfixée par `NEXT_PUBLIC_`, incluse dans un bundle web ou transmise au
Service Worker.

Références officielles :

- [Supabase — JWT claims et `amr`](https://supabase.com/docs/guides/auth/jwt-fields)
- [Supabase — suppression Admin](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)
- [Supabase — gestion des utilisateurs et sessions après suppression](https://supabase.com/docs/guides/auth/managing-user-data)
- [Supabase — déconnexion](https://supabase.com/docs/reference/javascript/auth-signout)
