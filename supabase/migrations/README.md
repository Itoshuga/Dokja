# Migrations Supabase

L'historique canonique se trouve dans `packages/database/drizzle`. Il contient les
contraintes, références à `auth.users` et politiques RLS compatibles Supabase.

Ce dossier n'accueille pas une seconde copie des mêmes fichiers : deux journaux de
migration divergents seraient dangereux. Tant qu'un projet Supabase CLI n'est pas
lié, les migrations sont appliquées avec `pnpm db:migrate` via `DATABASE_URL`.

Si le CLI Supabase devient le mécanisme de déploiement retenu, une étape dédiée
devra définir un transfert automatisé et un historique unique avant d'ajouter un
fichier ici.
