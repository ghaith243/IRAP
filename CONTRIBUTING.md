# Travailler à 5 sur le dépôt

## Une branche par story

```powershell
git switch main
git pull
git switch -c feature/US-206-ecran-validation
```

Nom de branche : `feature/<ID de la story>-<quelques-mots>` (ou `fix/...` pour une correction).

## Des commits préfixés par la story

```
US-206: raccourci V pour valider un segment
TS-04: tests du découpage en segments
```

## Une pull request relue par un autre membre

1. `npm run lint`, `npm run typecheck`, `npm test` (et `pytest` si vous touchez au Python) passent en local.
2. Poussez la branche et ouvrez une pull request vers `main`.
3. Un autre membre relit et approuve. La CI doit être verte.
4. Fusionnez, puis supprimez la branche.

Protégez `main` sur GitHub : Settings → Branches → Add rule → « Require a pull request before merging » et « Require status checks to pass ».

## Règle d'accès (toutes les stories)

Chaque écran et chaque route de l'API est réservé aux rôles qui en ont besoin. L'administrateur gère (comptes, routes, campagnes, paramètres) mais n'a pas les droits des autres rôles : il ne collecte pas et ne valide pas, sauf si on lui donne aussi ces rôles (les rôles se cumulent). Détail et exemples : `docs/acces.md`.

Quand votre story ajoute une route de l'API :

1. montez-la derrière `exigerConnexion` puis `exigerRole(...)` avec les seuls rôles utiles ;
2. **ajoutez sa ligne (méthode, chemin, rôles autorisés) au tableau de `apps/api/src/acces.test.ts`** : il vérifie pour chaque route le 401 sans connexion, le 403 avec un mauvais rôle et le succès avec le bon. Un autre test compare ce tableau aux routes réellement enregistrées : une route oubliée fait échouer la CI.

Quand elle ajoute un écran : déclarez-le dans `apps/web/src/menu.ts` (écran → rôles requis) et enveloppez sa route dans `<RouteRole chemin="…" />`. Cacher un lien ne protège rien.

## Définition de « terminé »

Une story passe à « Terminé » dans le backlog quand :

1. tous ses critères d'acceptation sont vérifiés ;
2. son code a des tests et la CI passe (dont `acces.test.ts` si elle ajoute une route) ;
3. un autre membre a relu et accepté la pull request ;
4. elle est fusionnée dans `main` et fonctionne avec `docker compose up` ;
5. la documentation touchée (API, conception, manuel) est à jour.

## Secrets

Jamais de mot de passe, de clé ou de jeton dans le code ni dans Git : ils vont dans `.env`, qui reste sur votre machine.
`.env.example` liste les variables attendues, avec des valeurs d'exemple.
Si un secret a été poussé par erreur, prévenez l'équipe et changez-le tout de suite : le supprimer du dépôt ne suffit pas.
