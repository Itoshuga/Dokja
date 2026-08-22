# Onboarding

## Parcours

L'onboarding transforme le premier lancement vide en initialisation rapide de la
bibliothèque, sans dupliquer les services d'Explore ou de tracking.

```mermaid
flowchart TD
    Landing --> Signup
    Signup --> Onboarding
    Onboarding --> Search[Recherche existante]
    Search --> Import[Import canonique de la série]
    Import --> Library[LibraryEntry PLANNED]
    Library --> Progress[Progression initiale par série]
    Progress --> Complete[Completion de l'onboarding]
    Complete --> Home[Home personnalisée]
```

Le parcours comporte trois écrans : Welcome, sélection multiple de séries, puis
progression. Le bouton « Passer pour l'instant » complète explicitement
l'onboarding et ouvre la Home. Il ne déduit jamais la complétion d'une Library
vide.

## État et routage

`user_profiles.onboarding_completed_at` est la source de vérité. La migration
`0009_add_onboarding_and_reading_history.sql` :

- crée un profil complété pour tous les comptes `auth.users` déjà présents ;
- installe un trigger qui crée les futurs profils avec une date de complétion
  nulle ;
- laisse `POST /me/onboarding/complete` fixer une seule fois la première date de
  complétion avec une opération idempotente.

Le proxy Next.js redirige un utilisateur authentifié et incomplet vers
`/onboarding` lorsqu'il ouvre une route produit ou une page d'authentification.
`/onboarding` reste accessible pendant le parcours et redirige vers `/home` une
fois terminé. Les routes publiques Landing, Explore et Series restent
accessibles anonymement ; les routes authentifiées redirigent vers `/login`.
Une erreur ponctuelle de lecture du profil échoue de façon ouverte afin d'éviter
une boucle de redirection.

## Sélection et reprise

La recherche utilise `GET /series/search`, la même query key qu'Explore, puis
`POST /series/import` et la mutation Library existante. Chaque sélection crée
immédiatement une `LibraryEntry` `PLANNED`. La contrainte unique par utilisateur
et série rend les retries et doubles sélections idempotents.

La Library est donc le brouillon durable : retour à l'étape précédente, refresh
ou reconnexion conservent les séries. Seul le numéro d'étape est mémorisé dans
`localStorage`, comme confort d'interface. Une désélection retire l'entrée selon
la sémantique existante de la Library, qui préserve une éventuelle progression.

L'import sélectionné réutilise la synchronisation initiale asynchrone existante.
Si aucun chapitre canonique n'est encore disponible, l'interface indique que la
préparation est en cours, permet de réessayer et permet toujours de conserver la
série en `PLANNED`.

## Progression initiale

Chaque série est sauvegardée indépendamment avec
`PUT /series/:seriesId/progress/initial` :

- « Pas commencé » efface la progression courante de la série et fixe
  `LibraryEntry.status = PLANNED` ;
- « En lecture » retrouve un vrai chapitre canonique, marque l'intervalle
  canonique correspondant et fixe le statut `READING` ;
- « Tout lu » marque tous les chapitres actuellement disponibles. Une série
  canonique `COMPLETED` devient `COMPLETED`; une série encore en cours reste
  `READING` et apparaît « À jour ».

Le picker interroge `GET /series/:seriesId/chapters?q=...&limit=20`. La recherche
porte sur `number_label` et le titre, puis conserve l'ordre canonique. Elle gère
donc des valeurs telles que `100`, `100.5`, `Prologue` ou `Special` sans
fabriquer d'identifiant depuis une saisie et sans rendre un select de 1 000
options.

## Historique, activité et statistiques futures

Une initialisation au chapitre 500 écrit l'état courant dans `chapter_progress`
avec `context = INITIAL_PROGRESS`, puis un seul événement
`reading_activity_events.type = INITIAL_PROGRESS_SET`. Elle ne produit jamais
500 événements de lecture.

`INITIAL_PROGRESS` est explicitement exclu des dates « récemment lu » de la Home
et doit être exclu des futures métriques « chapitres lus aujourd'hui ». Les
statistiques devront partir des événements `USER_ACTION` justifiables, pas du
volume de progression initialisée.

La progression utilisateur ne crée aucun `chapter_discovery` et aucun événement
catalogue. L'import initial conserve le mode `INITIAL_BACKFILL` de la
synchronisation : les chapitres historiques ne produisent donc ni activité
« nouveau chapitre » ni notification rétroactive. Les futures synchronisations
incrémentales restent éligibles selon le statut et la préférence de notification
de la Library. L'onboarding ne demande jamais la permission Web Push.

## Frontend et cache

Le bouton final n'exécute pas une transaction géante : une carte modifiée doit
être sauvegardée, tandis que son choix initial `PLANNED` est déjà persistant.
Il appelle ensuite uniquement la complétion. Les erreurs sont affichées et
réessayables par série.
Après succès, le frontend invalide de façon groupée l'état onboarding, Home,
Library et Activity avant de remplacer la route par `/home`.

Le layout est centré sur desktop et conçu pour 375 px et plus : cibles tactiles
d'au moins 44 px, CTA sticky avec safe area, titres tronqués, covers avec
fallback, états de chargement, focus replacé à chaque étape, libellés accessibles
et animations désactivées avec `prefers-reduced-motion`.
