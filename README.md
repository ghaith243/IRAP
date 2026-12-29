# iRAP Médenine

Plateforme d'évaluation de la sécurité des routes (méthode iRAP), appliquée au gouvernorat de Médenine.
Projet RSE · ISAMM × ONSR.

Une PWA prend une photo de la route tous les 100 m. Une IA propose les 8 attributs de chaque segment et un valideur les contrôle.
La plateforme calcule ensuite les étoiles et cartographie le risque à partir des accidents.

Ce dépôt contient la **base du sprint 0** :

| Story | Contenu | Où |
| --- | --- | --- |
| TS-01 | Dépôt unique, Docker Compose, lint, tests, CI GitHub Actions | racine, `.github/` |
| TS-02 | Modèle de données (10 collections MongoDB) et jeu de démonstration | `apps/api/src/models`, `npm run seed` |
| TS-03 | Page de test de la collecte sur téléphone (caméra, GPS, écran allumé, photo tous les X m) | `apps/web`, page « Test PWA » |
| TS-04 | Tracé des routes depuis OpenStreetMap, conversion position ↔ PK, découpage en segments | `apps/api/src/geo`, `npm run import-trace` |
| TS-05 | Service IA simulé avec le contrat du vrai modèle | `services/ia` |
| IA-205 | Extraction des images d'entraînement depuis les vidéos de trajets | `ml/extraire_images.py` |

## Prérequis (Windows)

- **Node.js 20.19 ou plus** : `node --version` doit afficher `v20.19.0` ou plus (le pilote MongoDB l'exige). Sinon, installez la dernière version LTS depuis https://nodejs.org
- **Docker Desktop** démarré (icône de la baleine dans la barre des tâches) : `docker -v`
- **Python 3.11 ou plus** : `py --version`
- **Git** et un compte GitHub
- Conseillé : Visual Studio Code

Placez le projet dans un dossier court et hors de OneDrive, par exemple `C:\dev\irap-medenine`.

## 1. Installer le projet

Dans PowerShell, depuis le dossier du projet :

```powershell
Copy-Item .env.example .env
notepad .env          # changez SEED_ADMIN_PASSWORD (8 caractères minimum) et JWT_SECRET (voir ci-dessous)
npm install
```

Le fichier `.env` contient vos réglages et secrets locaux. Il n'est jamais envoyé sur GitHub.

**JWT_SECRET est obligatoire** : c'est la clé qui signe les sessions de connexion. L'API refuse de démarrer (avec un message clair) s'il manque, s'il fait moins de 32 caractères ou s'il commence encore par « remplacez-moi ». Les commandes `docker compose` qui ne lancent pas l'API, comme `docker compose up -d mongo`, fonctionnent sans lui. Générez-le avec cette commande et collez le résultat dans `.env` :

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Ne le partagez avec personne et ne le versionnez jamais. Si vous aviez déjà un `.env`, ajoutez-y `JWT_SECRET` (voir `.env.example`).

## 2. Tout lancer avec Docker

```powershell
docker compose up --build
```

La première fois, comptez quelques minutes. Ensuite :

- application web : http://localhost:8080
- API : http://localhost:3000/api/v1/health
- service IA (documentation interactive) : http://localhost:8000/docs

Dans un second terminal, remplissez la base avec les données de démonstration :

```powershell
docker compose exec api npm run seed
```

Rechargez http://localhost:8080 et connectez-vous avec `admin@irap.local` et le mot de passe `SEED_ADMIN_PASSWORD` de votre `.env` : les trois services doivent être « ok » et la route « RN1 (démo) » apparaît.
Pour tout arrêter : `Ctrl+C`, puis `docker compose down`. Ajoutez `-v` pour effacer aussi la base.

## 3. Développer, avec rechargement à chaud

En développement, seuls MongoDB et l'IA tournent dans Docker. L'API et le web tournent sur votre machine :

```powershell
docker compose stop api web     # si la version Docker complète tournait
docker compose up -d mongo ia
npm run seed                    # une fois, ou après avoir vidé la base
npm run dev
```

- web : http://localhost:5173 (les appels `/api` sont relayés vers l'API)
- API : http://localhost:3000/api/v1/health

Toute modification du code recharge automatiquement le web et l'API.

## 4. Vérifier avant chaque pull request

```powershell
npm run lint
npm run typecheck
npm test
```

Pour le service IA et les scripts Python, créez une fois un environnement virtuel :

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r services/ia/requirements-dev.txt -r ml/requirements.txt
pytest services/ia
pytest ml/tests
```

Si PowerShell refuse `Activate.ps1`, lancez une fois `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
La même vérification tourne automatiquement sur GitHub à chaque pull request (`.github/workflows/ci.yml`).

## 5. Tester la collecte sur un vrai téléphone (TS-03)

Le navigateur du téléphone n'autorise la caméra et le GPS qu'en **HTTPS**. Un tunnel donne une adresse HTTPS à votre serveur local :

```powershell
winget install --id Cloudflare.cloudflared
npm run dev                                          # dans un premier terminal
cloudflared tunnel --url http://localhost:5173       # dans un second terminal
```

Le tunnel affiche une adresse `https://xxxx.trycloudflare.com`. Sur le téléphone :

1. Ouvrez cette adresse, puis installez l'application. Sur Android (Chrome) : menu ⋮ → **Installer l'application**. Sur iPhone (Safari) : **Partager** → **Sur l'écran d'accueil**.
2. Ouvrez l'application depuis son icône et allez sur **Test PWA**.
3. À pied, réglez 10 m. En voiture, téléphone fixé et tenu par un passager, gardez 100 m. Démarrez et autorisez la caméra et la position.
4. Laissez tourner 30 minutes, puis appuyez sur **Copier le rapport** et collez-le dans le compte rendu de TS-03.

Faites le test sur au moins un Android et un iPhone. L'adresse du tunnel change à chaque lancement : réinstallez l'application à chaque fois.

## 6. Importer le vrai tracé d'une route (TS-04)

La route de démonstration a un tracé **approximatif**. Pour une vraie route, relevez le point de départ et le point d'arrivée sur Google Maps : un clic droit sur la carte affiche les coordonnées et les copie.
Prenez les PK dans le rapport de l'ONSR.

```powershell
npm run import-trace -- --route RN1 --classe RN --pk-debut 0 --pk-fin 25 --depart "33.3549,10.5055" --arrivee "33.5200,10.3600"
```

Les coordonnées ci-dessus ne sont qu'un exemple de format : mettez les vôtres.
Le tracé est calculé sur OpenStreetMap par le serveur public OSRM, qui prend le chemin le plus rapide.
S'il s'écarte de la route voulue, ajoutez des points de passage avec `--via "lat,lon"`, autant que nécessaire.

Si vous avez déjà le tracé dans un fichier GeoJSON (par exemple dessiné sur https://geojson.io) :

```powershell
npm run import-trace -- --route RN19 --classe RN --pk-debut 0 --pk-fin 18 --fichier data/rn19.geojson
```

Le script signale un tracé dont la longueur s'écarte de plus de 2 % des PK déclarés.

### Tracés partagés dans le dépôt

Les tracés des routes inspectées à Médenine en 2022 sont versionnés dans `docs/traces/` (voir `docs/traces/README.md` : sources, PK, écarts ; ces tracés sont **provisoires**). Pour les recharger dans votre base :

```powershell
docker compose up -d mongo
npm run import-trace -- --route "RN1 Gabès-Médenine" --classe RN --pk-debut 452.1 --pk-fin 476.7 --fichier docs/traces/RN1_Gabes-Medenine.geojson
npm run import-trace -- --route "RN1 Médenine-Hassi Amor" --classe RN --pk-debut 482.6 --pk-fin 494.8 --fichier docs/traces/RN1_Medenine-Hassi_Amor.geojson
npm run import-trace -- --route RN19 --classe RN --pk-debut 0 --pk-fin 10.4 --fichier docs/traces/RN19.geojson
```

Pour contrôler un tracé et le partager :

```powershell
# essai à blanc : écrit data/apercu/<route>.geojson (à glisser sur geojson.io), sans toucher à la base
npm run import-trace -- --route RN19 --classe RN --pk-debut 0 --pk-fin 10.4 --depart "33.34329,10.49076" --arrivee "33.253855,10.461599" --controle-pk 0.5 --a-blanc
# comparer le tracé en base aux voies OpenStreetMap (un appel Overpass : ne pas l'enchaîner en boucle)
npm run verifier-trace -- --route RN19 --ref RN19
# exporter un tracé en base vers un fichier GeoJSON
npm run export-trace -- --route RN19 --sortie docs/traces/RN19.geojson
```

L'import refuse d'enregistrer un tracé dont la longueur s'écarte de plus de 2 % de (PK de fin − PK de début).

## 7. Préparer les images d'entraînement (IA-202, IA-205)

1. **Filmez** vos trajets de jour, en 1080p, en mode paysage, téléphone fixé au pare-brise ou tenu par un passager. Jamais par le conducteur.
2. Nommez chaque vidéo par trajet, par exemple `rn1_aller_2026-12-20_matin.mp4`, et rangez-les dans `data/videos` (dossier ignoré par Git).
3. **Extrayez** une image par seconde, sans les images floues ni les quasi-doublons :

```powershell
.venv\Scripts\Activate.ps1
py ml/extraire_images.py --entree data/videos --sortie data/images
```

Le script écrit les images et `data/images/manifeste.csv` (fichier, trajet, instant, netteté).
S'il écarte trop ou trop peu d'images, ajustez `--seuil-nettete` (défaut 60) et `--seuil-doublon` (défaut 4).

4. **Importez** les images dans la plateforme (IA-201), depuis `data/images` ou un autre dossier (`-- --dossier data/autre`) :

```powershell
npm run importer-images
```

Les images sont copiées dans `PHOTOS_DIR/entrainement`. On peut relancer la commande après avoir ajouté des images : celles qui sont déjà importées gardent leur annotation.

5. **Annotez** dans « Annotation » (rôle `valideur`), sans proposition de l'IA. Au clavier : `1` à `3` choisissent la valeur de l'attribut surligné, `V` enregistre, `R` reprend les valeurs de l'image précédente, `←` y revient. « Écarter » retire une image illisible. On peut s'arrêter à tout moment : on reprend à la même image.
6. **Exportez** le CSV (rôle `administrateur`, même écran) : le nom de l'image et les 8 attributs, une ligne par image annotée.

Chaque base a ses propres annotations. Si chacun annote sur son PC, donnez à chacun des trajets différents, puis réunissez les CSV.

### Pré-annotation (IA-206)

```powershell
pip install -r ml/requirements-preannotation.txt
py ml/preannoter.py --limite 20           # essai ; sans --limite pour tout le dossier
npm run importer-preannotations -- --exclure-trajet <trajet du jeu de test>
npm run temps-annotation                  # après avoir annoté avec et sans
```

Dans « Annotation », cochez « pré-remplir avec les modèles » et vérifiez chaque valeur. Seuls `pietons_cyclistes`, `trottoir`, `glissiere` et `separation` (marquage visible) sont proposés. Les poids Mapillary Vistas ont leur propre licence : vérifiez-la sur la page du modèle et notez la source dans le rapport.

## 8. Collecter une campagne (US-106, US-107, US-108)

L'application du collecteur est à `/collecte` (rôle `collecteur` seulement : un administrateur sans ce rôle n'a pas « Collecte » dans le menu et reçoit « Accès refusé » ; pour qu'il collecte, on ajoute le rôle `collecteur` à son compte, voir `docs/acces.md`) : liste des campagnes, liste de contrôle avant le départ, écran de collecte en paysage, puis « Mes photos » (`/collecte/<id>/photos`).

- Les photos sont prises sans appui depuis la caméra arrière (1280 px de large, JPEG qualité 0,8), tous les `pasPhotoKm` kilomètres.
- Elles sont d'abord rangées **sur le téléphone**, dans IndexedDB (base `irap-collecte`), avec leurs métadonnées (`MetadonneesPhoto`, dans `packages/shared`).
- Elles sont ensuite envoyées une par une (`POST /campaigns/:id/photos`, US-109). L'image n'est effacée du téléphone qu'après l'accusé de réception ; la miniature reste. En cas de panne, l'envoi réessaie seul après 5 s, 15 s, 45 s, puis toutes les 60 s, et le bouton « Réessayer » repart tout de suite.
- Le serveur range les fichiers dans `PHOTOS_DIR/<campagne>/<clientId>.jpg` et `<clientId>_min.jpg`. Une photo renvoyée n'est jamais enregistrée deux fois.
- À la réception, chaque photo est rattachée à son segment de 100 m (US-110), ou marquée « hors itinéraire » à plus de 30 m du tracé (paramètre `collecte.distance_hors_itineraire_m`). Les segments naissent avec la campagne. `npm run rattacher` refait tout le rattachement : à lancer une fois pour les photos reçues avant US-110, puis après un nouveau tracé ou un autre seuil.
- L'API envoie ensuite chaque photo au service IA, en arrière-plan (US-205) : les 8 propositions et leur confiance sont gardées sur la photo, et réunies sur son segment. Si le service IA est arrêté, les photos attendent et l'analyse reprend seule. Une proposition n'est pas une valeur finale : c'est le valideur qui décide (US-206).
- Le valideur et le consultant les parcourent dans « Photos » (US-111) : un point par photo sur la carte, et une visionneuse dans l'ordre de la route (boutons, flèches du clavier ou « Lecture »).
- Le valideur contrôle les segments dans « Validation » (US-206) : la photo, les 8 attributs et la confiance de l'IA, en orange sous le seuil `ia.seuil_confiance`. Raccourcis : `V` valide et passe au suivant, `1` à `8` ouvrent un menu, les flèches changent de segment. Un segment validé a toujours ses 8 valeurs ; un segment rejeté n'en a aucune et reste incomplet. La valeur de l'IA est toujours gardée à côté de la décision.
- Une campagne terminée reste visible dans « Mes campagnes » du téléphone qui a pris ses photos.
- L'application demande `navigator.storage.persist()` au démarrage d'une collecte et affiche la place utilisée et restante.

### Mode simulation (développement seulement)

Pour essayer la collecte à son bureau, sans caméra ni GPS : ouvrir l'application lancée par `npm run dev` avec `?simulation=1`, par exemple `http://localhost:5173/collecte?simulation=1`.

- **Faux GPS** : suit la trace de la route de la campagne à 50 km/h avec un peu de bruit (quelques mètres). Il ne se met en route qu'au clic sur « Démarrer la collecte ».
- **Fausse caméra** : une image de test numérotée, photographiée comme la vraie.
- Le téléphone est considéré comme branché. Un bandeau et le badge « SIMULATION » rappellent le mode.
- Le mode est retenu pour l'onglet : `?simulation=0` le désactive. `?vitesse=80` change la vitesse simulée (en km/h, 50 par défaut ; à garder sur l'adresse de la page de la campagne).
- Il n'existe **que** en développement (`import.meta.env.DEV`) : la version construite par `npm run build` ignore le paramètre, et le code de simulation n'y figure pas.

Pour un essai de bout en bout : se connecter avec un compte collecteur (`collecteur@irap.local` pour la démo), ouvrir la campagne de démonstration avec `?simulation=1`, cocher « Téléphone fixé », démarrer, laisser rouler environ 1 km (une photo tous les 100 m), arrêter, puis ouvrir « Mes photos ». Une campagne passée à `en_cours` ou `terminee` par l'essai se remet à `preparee` dans la base avec mongosh.

## Avancement en kilomètres (US-310)

En haut de la page « Étoiles » d'une campagne : les kilomètres photographiés, validés et restant à valider, avec une barre d'avancement, pour la campagne et pour toute sa route. Pour la route, un même segment d'un même sens n'est compté qu'une fois.

## Accidents (US-401, US-402)

Dans « Accidents » (rôle `administrateur`), on saisit un accident à la main ou on dépose un fichier CSV. Colonnes, dans n'importe quel ordre : `date`, `route`, `pk`, `gravite`, `usager` (modèle à télécharger sur l'écran).

- Date : `20/12/2026` ou `2026-12-20`. PK : `12,4` ou `12.4`. Séparateur : `;`, `,` ou tabulation. Fichiers d'Excel (Windows-1252) et UTF-8.
- Gravité : `deces`, `blessure_grave`, `blessure_legere`. Usager : `vehicule`, `motocycliste`, `pieton`, `cycliste`. Les libellés (« Blessure grave ») sont acceptés aussi.
- Le fichier est d'abord contrôlé sans rien écrire (`?dryRun=true`) : le rapport donne « ligne N : motif ». Après confirmation, seules les lignes valides sont importées.
- Même date, même route, même PK et même gravité : c'est un doublon, il est refusé. Réimporter un fichier corrigé n'ajoute donc que les lignes manquantes.
- Des données inventées pour la démo se cochent « fictives » à l'import : elles sont signalées partout.

## Trafic (TMJA, US-403)

Sur la fiche d'une route (rôle `administrateur`), la section « Trafic (TMJA) » enregistre le nombre moyen de véhicules par jour avec son année de mesure, pour toute la route ou pour une portion (PK de début et de fin).

- TMJA : nombre entier plus grand que 0. Année obligatoire. Plusieurs années possibles ; une seule mesure par route, portion et année.
- Pour une section et une période d'analyse, le TMJA retenu (`tmjaRetenu`, `packages/shared/src/trafic.ts`) est celui d'une portion qui couvre le milieu de la section, sinon celui de toute la route ; parmi eux, le plus récent dans la période, sinon le plus proche.
- Sans TMJA, seule la densité d'accidents sera calculée (F4.6).
- Une route ne peut pas être raccourcie si une portion de TMJA en sortirait ; supprimer la route supprime ses mesures.

## Sections d'analyse du risque (US-404)

Sur la fiche d'une route, la section « Sections d'analyse du risque » montre la route découpée à partir de son PK de début, tous les `risque.longueur_section_km` (1 km par défaut, de 0,1 à 10 km, dans Paramètres), avec les accidents de chaque section par gravité.

- La dernière section est plus courte : sa vraie longueur est gardée (elle servira à la densité, US-406).
- Chaque accident va dans la section qui contient son PK ; un PK sur une limite va dans la section qui commence là, le PK de fin de la route dans la dernière.
- Le découpage est recalculé à chaque lecture (`GET /routes/:id/sections`, administrateur et consultant) : une nouvelle longueur redécoupe et rattache tout de suite, sans rien recalculer à la main.

## Période d'analyse, F&SI et FI (US-405)

Le consultant ouvre **Risque** dans le menu, choisit une route et une période (années de début et de fin, comptées en entier). L'administrateur a le même choix sur la fiche de la route.

- Par défaut, la période va de la première à la dernière année d'accident de la route.
- Par section : les accidents de la période, les **F&SI** (décès et blessures graves) et les **FI** (décès seuls), comme dans le rapport de l'ONSR.
- Sous 3 ans, un avertissement rappelle qu'un seul accident de plus peut changer le niveau d'une section.
- API : `GET /routes/:id/sections?debut=2017&fin=2021` (les deux années, ou aucune).

## Densité et risque rapporté au trafic (US-406)

Pour chaque section et la période choisie (formules du cahier des charges §3.4, `packages/shared/src/sections.ts`) :

- densité = F&SI ÷ (longueur en km × nombre d'années), en accidents par km et par an ;
- risque rapporté au trafic = F&SI ÷ (TMJA × 365 × longueur en km × nombre d'années) × 1 000 000, en accidents par million de km parcourus, avec le TMJA retenu par `tmjaRetenu` (US-403) ;
- sans TMJA : densité seule, et la section est signalée ;
- testé avec l'exemple du cahier des charges : 1 km, 5 ans, 4 F&SI, TMJA 6 000 → 0,8 et ≈ 0,37.

## Niveaux de risque (US-407)

Chaque section reçoit un niveau pour la densité et un pour le risque rapporté au trafic : vert (faible), jaune (faible à modéré), orange (modéré), rouge (modéré à élevé), noir (élevé). Le niveau est le premier des 5 intervalles qui contient la valeur.

- Bornes dans **Paramètres → Niveaux de risque** (`niveaux.densite`, `niveaux.risque_trafic`), modifiables et historisées comme les bandes d'étoiles ; le classement suit tout de suite.
- Le cahier des charges ne les chiffre pas : valeurs **provisoires** (densité 0,1 · 0,25 · 0,5 · 1 ; risque 0,05 · 0,1 · 0,2 · 0,4), à reprendre de la spécification iRAP. Avec elles, l'exemple du cahier des charges est « rouge ».
- Sans TMJA, pas de niveau de risque rapporté au trafic.

## Carte du risque (US-408)

Au-dessus du tableau des sections (page **Risque** du consultant, fiche de la route de l'administrateur), une carte montre chaque section dans la couleur de son niveau.

- Sélecteurs : densité / risque rapporté au trafic, et F&SI / FI (les FI utilisent les mêmes bornes que les F&SI).
- Sur la carte du risque rapporté au trafic, une section sans TMJA reste visible, en pointillés gris.
- Clic sur une section : ses accidents par gravité, son TMJA retenu et ses valeurs calculées.
- Chaque section de `GET /routes/:id/sections` porte sa portion du tracé (`geometrie`), découpée par ses PK.

## À contrôler d'abord (US-208)

Dans l'écran de validation, « Ordre : à contrôler d'abord » range les segments du plus incertain au moins incertain : un segment sans proposition de l'IA d'abord, puis par confiance la plus basse de ses 8 attributs (`confianceMin` dans `GET /campaigns/:id/segments`). Une liste montre les segments à valider sous le seuil (`ia.seuil_confiance`, 0,8, modifiable dans Paramètres) ; « Suivant » et la validation suivent cet ordre. Le compteur « validés / total » reste affiché.

## Validation groupée (US-213)

Dans « Validation », « Valider plusieurs segments » liste les segments à valider dont aucun des 8 attributs n'est « à contrôler » et qui ont une photo. Le valideur les coche, puis confirme. Le serveur les revérifie : un segment modifié entre-temps est ignoré. Ces segments n'ont pas de durée de contrôle et ne comptent pas dans le temps moyen avec l'IA.

## Saisie à la main (US-209)

- « Photo inutilisable » dans « Validation » vide les 8 menus : tout est saisi à la main et noté « manuelle ». La proposition de l'IA est gardée.
- Les boutons « Voisin » affichent la photo du segment photographié le plus proche, avant ou après.
- « Inclure les segments sans photo » permet de les saisir eux aussi.
## Origine des valeurs (US-207)

- La fiche d'un segment (carte des étoiles) montre l'origine de chaque valeur (IA, validée, corrigée, manuelle), leur nombre, l'auteur et la date de la validation.

## Temps gagné avec l'IA (US-212)

En bas de « Étoiles », le consultant voit le temps moyen et médian par segment avec l'IA (ouverture de la photo → validation) et à la main (mode annotation, sans pré-remplissage), et les heures gagnées sur la campagne : (moyenne à la main − moyenne avec l'IA) × nombre de segments mesurés. Les durées de plus de 5 minutes sont écartées.

## Classement et statistiques des accidents (US-409)

Sous la carte du risque :

- **les 10 sections les plus risquées** selon la mesure choisie sur la carte (densité ou risque rapporté au trafic, F&SI ou FI), avec leur niveau ; une section sans accident de cette gravité, ou sans TMJA pour le risque rapporté au trafic, n'est pas classée ; un clic ouvre la section sur la carte et la cadre ;
- **les accidents de la période** en barres : par année (toutes les années de la période), par gravité et par catégorie d'usager, avec la part des F&SI.

Les statistiques sont dans la réponse de `GET /routes/:id/sections` (`statistiques`) ; le classement est calculé par `plusRisquees` (`packages/shared/src/sections.ts`).

## Croisement accidents × étoiles : le risque caché (US-410)

Sous le classement, une matrice de 4 cases compte les sections : danger confirmé (beaucoup d'accidents, 1 ou 2 étoiles), **risque caché** (peu d'accidents, 1 ou 2 étoiles), comportement (beaucoup d'accidents, 3 étoiles ou plus), peu risquée. Puis la liste et la carte des sections à risque caché.

Règles de conception :

- les étoiles sont celles des **occupants**, dans la campagne la plus récente de la route qui a des étoiles calculées ;
- une section est « 1 ou 2 étoiles » si **plus de la moitié de sa longueur** l'est (segments de 100 m, partie commune seulement) ; elle n'est pas classée tant que moins de la moitié de sa longueur a des étoiles ;
- « beaucoup d'accidents » : **niveau orange ou plus** pour la mesure choisie sur la carte.

Le croisement n'est utile que si la campagne est validée sur une bonne partie de la route.

## Jeu fictif d'accidents et de TMJA (US-412)

Pour tester la cartographie du risque sans les données de l'ONSR :

```bash
npm run jeu-fictif                      # route « RN1 (démo) »
npm run jeu-fictif -- "Nom de la route"
```

1. Le script écrit `data/fictif/accidents_fictifs.csv` : 300 accidents de 2017 à 2021 (environ 1 sur 5 mortel ou grave, avec quelques « points noirs »), puis 8 lignes en erreur volontaire (date impossible, date absente, route inconnue, PK hors route, PK non numérique, gravité inconnue, usager absent, doublon).
2. Il enregistre des TMJA fictifs sur la route (source « fictif ») ; un TMJA saisi à la main pour la même année et la même portion garde la priorité.
3. Importez le fichier dans **Accidents → Importer un fichier**, en cochant **« Ce sont des données fictives »** : le contrôle doit annoncer 300 lignes valides et 8 refusées.

La génération est reproductible (même graine, même fichier). Partout où elles servent, les données fictives sont signalées : badge « Fictif » dans la liste des accidents et des TMJA, bandeau « Jeu fictif » sur la page Risque.

## Étoiles (US-301, US-302)

Chaque segment validé reçoit un score (SRS) et de 1 à 5 étoiles pour les occupants, les motocyclistes, les piétons et les cyclistes. Le calcul est un module pur, `packages/shared/src/etoiles.ts`, testé avec les dix exemples du cahier des charges.

- Un segment non validé, ou qu'aucun tronçon ne couvre, est « incomplet » : il n'a pas d'étoiles.
- Vitesse de calcul : la plus élevée entre la vitesse limite du tronçon et la moyenne GPS du segment, arrondie au km/h.
- Piétons et cyclistes : « non applicable » s'ils ne sont ni attendus sur le tronçon, ni visibles sur le segment ou ses deux voisins.
- Un segment à cheval sur deux tronçons prend le cas le plus défavorable.
- Le calcul se fait à chaque validation (le segment et ses voisins). Après un changement de paramètre ou de tronçon, l'administrateur clique sur « Recalculer », dans « Paramètres » ou sur la fiche d'une campagne, qui signale « à recalculer ».

Le consultant voit la route colorée dans « Étoiles » (US-303) : on choisit la catégorie d'usagers, et un clic sur un segment donne sa photo, ses attributs, son calcul et le facteur qui pèse le plus. Gris : non applicable. Pointillé : incomplet. Sous la carte, les statistiques (US-304) : pour chaque catégorie, la part de la longueur à chaque niveau d'étoiles, comparée à la cible de 2030 (paramètre `stats.cible_3_etoiles`, 75 %). Puis la liste des segments à 1 ou 2 étoiles (US-305), du plus dangereux au moins dangereux, avec leur cause : un clic les montre sur la carte.

## Simulation de contre-mesures (US-308)

Dans « Étoiles », un clic sur un segment noté ouvre son panneau. Sous « Simuler une contre-mesure », on coche par exemple « Ajouter une glissière » : les nouvelles étoiles et le nouveau SRS s'affichent à côté des actuels, pour les quatre catégories. Rien n'est enregistré et aucun coût n'est calculé.

Pour la démo : choisir un segment à 1 ou 2 étoiles dans la liste sous la carte, puis cocher une ou deux contre-mesures.

## Paramètres du calcul (US-306)

Les facteurs, les bandes d'étoiles et les seuils du cahier des charges (§3.2 et §3.3) sont en base, et l'administrateur les modifie dans « Paramètres ». Leurs valeurs d'origine sont dans `packages/shared/src/parametres.ts`. `npm run seed` les crée sans jamais écraser une valeur modifiée. Chaque changement garde l'ancienne valeur, la nouvelle, l'auteur et la date. Une valeur impossible (bornes dans le désordre, facteur négatif) est refusée.

## Structure du dépôt

```
irap-medenine/
├── apps/
│   ├── web/          React + Vite + PWA : application web et test de collecte mobile
│   └── api/          Node.js + Express + Mongoose + Turf.js
├── services/
│   └── ia/           FastAPI : /health, /predict (simulé au sprint 0)
├── packages/
│   └── shared/       codes des 8 attributs, valeurs du domaine, paramètres initiaux
├── ml/               extraction d'images, plus tard entraînement et évaluation
├── docs/             conception et liens utiles
├── data/             photos, vidéos et images (jamais versionnées)
└── docker-compose.yml
```

## Problèmes fréquents sous Windows

- **`docker` ne répond pas** : démarrez Docker Desktop et attendez l'icône verte. Docker Desktop a besoin de WSL 2 (`wsl --install`, puis redémarrage).
- **Port déjà utilisé** (3000, 5173, 8000, 8080 ou 27017) : `netstat -ano | findstr :3000` donne le PID du programme à fermer.
- **L'API affiche « MongoDB injoignable »** : lancez `docker compose up -d mongo` ; l'API réessaie toute seule toutes les 5 s.
- **« Email ou mot de passe incorrect » avec le bon mot de passe** : un MongoDB installé sur le PC répond peut-être à la place de celui de Docker. Dans `.env`, mettez `MONGO_PORT=27018` et `MONGO_URL=mongodb://127.0.0.1:27018/irap`, puis `docker compose up -d mongo ia` et relancez `npm run dev`.
- **`npm run seed` échoue sur le mot de passe** : choisissez `SEED_ADMIN_PASSWORD` dans `.env` (8 caractères minimum).
- **Le téléphone affiche encore l'ancienne version** : la PWA garde ses fichiers en cache. Fermez-la complètement et rouvrez-la.

## Documents du projet

Cahier des charges, product backlog et conception : voir `docs/README.md`. Règles de travail en équipe : `CONTRIBUTING.md`.
