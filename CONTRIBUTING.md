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

## Définition de « terminé »

Une story passe à « Terminé » dans le backlog quand :

1. tous ses critères d'acceptation sont vérifiés ;
2. son code a des tests et la CI passe ;
3. un autre membre a relu et accepté la pull request ;
4. elle est fusionnée dans `main` et fonctionne avec `docker compose up` ;
5. la documentation touchée (API, conception, manuel) est à jour.

## Secrets

Jamais de mot de passe, de clé ou de jeton dans le code ni dans Git : ils vont dans `.env`, qui reste sur votre machine.
`.env.example` liste les variables attendues, avec des valeurs d'exemple.
Si un secret a été poussé par erreur, prévenez l'équipe et changez-le tout de suite : le supprimer du dépôt ne suffit pas.
