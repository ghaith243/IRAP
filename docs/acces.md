# Règle d'accès (US-102)

**Chaque écran et chaque route de l'API est réservé aux rôles qui en ont besoin.**

Les rôles sont `administrateur`, `collecteur`, `valideur` et `consultant`. Ils se cumulent : un compte peut en avoir plusieurs, et un seul rôle en commun avec ceux d'une route suffit.

L'administrateur **gère** : comptes, routes, campagnes, paramètres. Il n'a pas les droits des autres rôles : il ne collecte pas et ne valide pas, sauf si on lui donne aussi le rôle de collecteur ou de valideur. Pour qu'un administrateur collecte, on ajoute le rôle `collecteur` à son compte.

Cette règle vaut pour toutes les stories. Une route ou un écran sans rôle déclaré est une erreur.

## Où c'est écrit dans le code

| Quoi | Où |
| --- | --- |
| Routes de l'API, avec leurs rôles | `apps/api/src/app.ts` (`exigerConnexion` puis `exigerRole(...)`) |
| Vérification de chaque route | `apps/api/src/acces.test.ts` (un tableau : méthode, chemin, rôles autorisés) |
| Écrans et menu, avec leurs rôles | `apps/web/src/menu.ts` (un seul fichier) |
| Protection d'une page | `<RouteRole chemin="…" />` dans `apps/web/src/App.tsx` (page « Accès refusé ») |

Cacher un lien du menu ne protège rien : l'API refuse (403) et la page aussi.

## Ajouter une route ou un écran

1. **API** : montez la route derrière `exigerConnexion(auth)` puis `exigerRole(...)` avec les seuls rôles utiles. Toute route sans `exigerRole` est ouverte à tout utilisateur connecté : à ne faire que si c'est voulu (par exemple `/auth/me`).
2. **Ajoutez une ligne** au tableau `ACCES` de `apps/api/src/acces.test.ts`. Un test compare ce tableau aux routes réellement enregistrées : une route oubliée fait échouer la CI.
3. **Web** : ajoutez l'écran à `apps/web/src/menu.ts` avec ses rôles, puis une `<RouteRole>` autour de sa `<Route>`.
4. Un test métier de la story vérifie ce que la route fait ; `acces.test.ts` ne vérifie que qui y a droit.

## Ce que `acces.test.ts` vérifie, pour chaque route

- `401` sans connexion, et avec un jeton invalide ;
- `403` pour chaque rôle non autorisé (un compte qui n'a que ce rôle), et pour un compte qui les cumule tous sauf les rôles autorisés ;
- `403 mot_de_passe_a_changer` tant que le mot de passe temporaire n'est pas remplacé (sauf `/auth/me`, `/auth/mot-de-passe`, `/auth/logout`) ;
- un succès avec chacun des rôles autorisés ;
- un administrateur seul est refusé partout où `administrateur` n'est pas dans les rôles autorisés.

## Droits actuels

| Route | Rôles |
| --- | --- |
| `GET /health` | public (sert aux sondes Docker) |
| `POST /auth/login`, `POST /auth/logout` | public |
| `GET /auth/me`, `PATCH /auth/mot-de-passe` | tout utilisateur connecté |
| `GET /routes`, `GET /routes/:id` | tout utilisateur connecté (lecture) |
| `GET /routes/:id/sections` (sections d'analyse du risque et leurs accidents) | administrateur, consultant |
| `POST /routes`, `PATCH /routes/:id`, `DELETE /routes/:id`, `PUT /routes/:id/troncons` | administrateur (écriture) |
| `GET /users`, `POST /users`, `PATCH /users/:id` | administrateur |
| `GET /campaigns`, `GET /campaigns/:id` | tout utilisateur connecté, filtré selon le rôle (voir ci-dessous) |
| `GET /campaigns/:id/photos`, `GET /photos/:id/file` | valideur ou consultant |
| `GET /campaigns/:id/progress` (kilomètres photographiés, validés, restants) | consultant |
| `GET /campaigns/:id/stars` (carte des étoiles), `GET /campaigns/:id/worst` (segments à 1 ou 2 étoiles), `GET /campaigns/:id/stats` (statistiques) | consultant |
| `GET /campaigns/:id/temps` (temps gagné avec l'IA) | consultant |
| `POST /campaigns/:id/compute` (recalculer les étoiles) | administrateur |
| `GET /segments/:id` | valideur ou consultant |
| `POST /segments/:id/simulate` (effet d'une contre-mesure, rien n'est enregistré) | consultant |
| `GET /campaigns/:id/segments`, `PUT /segments/:id/attributes` | valideur |
| `GET /campaigns/:id/segments/validables`, `POST /campaigns/:id/segments/validate` (validation groupée) | valideur |
| `GET /annotation/next`, `GET` et `PUT /annotation/images/:id`, `GET /annotation/images/:id/file` | valideur |
| `GET /annotation/avancement` | valideur ou administrateur |
| `GET /annotation/export.csv` | administrateur |
| `GET /accidents`, `POST /accidents`, `POST /accidents/import`, `DELETE /accidents/:id` | administrateur |
| `GET /traffic`, `POST /traffic`, `DELETE /traffic/:id` (TMJA) | administrateur |
| `GET /parameters`, `PATCH /parameters/:key` | administrateur |
| `POST /campaigns`, `PATCH /campaigns/:id`, `DELETE /campaigns/:id` | administrateur |
| `POST /campaigns/:id/photos` | collecteur (ses campagnes `en_cours` ou `terminee`) |
| `PATCH /campaigns/:id/statut` | collecteur (ses campagnes) ou administrateur, selon la transition (voir ci-dessous) |

| Écran | Rôles |
| --- | --- |
| `/` (accueil) | tout utilisateur connecté |
| `/mot-de-passe` | tout utilisateur connecté |
| `/admin/comptes` | administrateur |
| `/admin/routes`, `/admin/routes/nouvelle`, `/admin/routes/:id` | administrateur |
| `/collecte`, `/collecte/:id`, `/collecte/:id/photos` (« Mes photos ») | collecteur seulement |
| `/photos`, `/photos/:id` (carte et visionneuse) | valideur ou consultant |
| `/etoiles`, `/etoiles/:id` (carte des étoiles) | consultant |
| `/risque` (sections d'analyse et accidents par période) | consultant |
| `/validation`, `/validation/:id` (photo et 8 attributs d'un segment) | valideur |
| `/annotation` (images d'entraînement) | valideur (annote) ou administrateur (avancement et export) |
| `/admin/campagnes`, `/admin/campagnes/nouvelle`, `/admin/campagnes/:id` | administrateur |
| `/admin/accidents` (saisie et import CSV) | administrateur |
| `/admin/parametres` (facteurs, bandes d'étoiles et seuils) | administrateur |
| `/test-pwa` | public (page de test de la caméra et du GPS sur téléphone, TS-03) |

Page d'arrivée après la connexion (`pageAccueilPour`, dans `menu.ts`) : tout compte qui a le rôle collecteur → `/collecte` (même s'il est aussi administrateur) ; administrateur sans ce rôle → `/admin/comptes` ; valideur ou consultant → `/photos` ; les autres → `/`. Si le mot de passe est temporaire, c'est `/mot-de-passe` d'abord. Une page demandée avant la connexion garde la priorité.

## Campagnes (US-105, US-106) : qui voit et change quoi

L'administrateur **gère** les campagnes mais **ne collecte pas** : un administrateur sans le rôle `collecteur` n'a pas « Collecte » dans le menu et reçoit « Accès refusé » sur `/collecte`.

- `GET /campaigns` : un collecteur reçoit **ses** campagnes `preparee` ou `en_cours` (la liste de l'écran de collecte) ; un administrateur sans le rôle collecteur reçoit **toutes** les campagnes, tous statuts, avec leur avancement (photos reçues / attendues) et les filtres `statut`, `route` et `collecteur`. Un compte qui cumule les deux rôles reçoit par défaut la liste de collecte ; `?vue=gestion` (administrateur seulement, 403 sinon) lui donne la liste de gestion : c'est ce que demande l'écran `/admin/campagnes`. Le valideur et le consultant reçoivent toutes les campagnes sauf les `preparee` (US-111) ; s'ils cumulent un autre rôle, ils les demandent avec `?vue=consultation`.
- `GET /campaigns/:id` : un collecteur lit **les siennes** seulement (`404` sinon, pour ne pas révéler l'existence d'une campagne d'un autre) ; un administrateur, un valideur ou un consultant les lit **toutes**. La réponse contient l'avancement et les `transitionsPossibles` de l'utilisateur connecté.
- `POST /campaigns`, `PATCH /campaigns/:id`, `DELETE /campaigns/:id` : administrateur. Le collecteur doit être un compte actif qui a le rôle collecteur (400 sinon). `pkDebut` et `pkFin` (facultatifs) limitent la campagne à une partie de la route ; sans eux, elle la couvre toute. Modification : tous les champs tant que la campagne est `preparee`, ensuite seulement `vehicule` (409). Suppression : seulement `preparee` et sans photo (409).
- `PATCH /campaigns/:id/statut` : le tableau des transitions est dans `packages/shared` (`TRANSITIONS_STATUT`) et sert à l'API comme à l'écran. Une transition interdite renvoie `409` avec les transitions possibles dans `details.possibles`.

| Transition | Qui |
| --- | --- |
| `preparee → en_cours`, `en_cours → terminee` | le collecteur, sur **ses** campagnes |
| `terminee → en_cours` (rouvrir une collecte incomplète) | l'administrateur |
| `terminee → validee` | personne pour l'instant (validation, F2) |

Un administrateur qui a aussi le rôle collecteur a les deux séries : les transitions du collecteur sur ses campagnes, la réouverture sur toutes.

## Comptes : règles de l'API

- Email en minuscules, unique (409 sinon). Au moins un rôle. Mot de passe de 8 à 72 caractères, et 72 **octets** au plus (limite de bcrypt : une lettre accentuée compte pour 2).
- Un compte créé ou réinitialisé par un administrateur a `doitChangerMotDePasse = true` : tant qu'il n'a pas choisi son propre mot de passe, toute route sauf `/auth/me`, `/auth/mot-de-passe` et `/auth/logout` répond `403` avec le code `mot_de_passe_a_changer`. Les comptes du seed sont à `false`.
- Pas de suppression : on désactive, car les campagnes gardent leur collecteur.
- Garde-fous (409) : un administrateur ne peut ni se désactiver, ni retirer son propre rôle administrateur ; le dernier administrateur actif ne peut être ni désactivé ni rétrogradé.
- `versionJeton` : entier porté par le compte et par le jeton de session. Il augmente à chaque changement ou réinitialisation de mot de passe, à chaque changement de rôles et à chaque désactivation ; un jeton d'une autre version est refusé (401). Quand on change son propre mot de passe, la session en cours reçoit un jeton neuf et reste ouverte, les autres tombent.

## Photos et données : toutes les portes (QL-501)

Une photo peut montrer des personnes et des plaques. Elle n'est accessible qu'à un compte connecté qui a le bon rôle.

| Porte | Protection |
| --- | --- |
| API | `exigerConnexion` puis `exigerRole` sur chaque route, vérifiés par `acces.test.ts` (anonyme, mauvais rôle, bon rôle) |
| Cache du navigateur | L'API répond `no-store`. Les images sont en `no-cache` (`apps/api/src/fichiers.ts`) : le navigateur redemande à l'API à chaque affichage, donc une image déjà vue ne s'ouvre plus après la déconnexion |
| Serveur de développement | Vite ne sert que `apps/web`, `packages/shared` et `node_modules` (`server.fs.allow`) : jamais `data/` |
| Docker | MongoDB, le service IA et l'API ne sont joignables que depuis le PC (`127.0.0.1`) ; les autres appareils passent par le web |
| Téléphone partagé | Les photos gardées sur un téléphone ne sont montrées qu'à leur collecteur. Hors connexion, l'application ne peut pas le vérifier et les montre |

Pour la mise en ligne : HTTPS et `COOKIE_SECURE=true`, un `JWT_SECRET` neuf, un mot de passe sur MongoDB.
