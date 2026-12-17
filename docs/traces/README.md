# Tracés des routes inspectées par l'ONSR (Médenine, 2022)

> **Tracés provisoires.** Les PK de ces tracés sont **interpolés** : le tracé suit la route OpenStreetMap
> entre un point de départ et un point d'arrivée, et le PK d'un point se déduit de la distance parcourue
> depuis le PK de début, l'écart de longueur étant réparti sur toute la route. Ils ne reposent pas sur des bornes kilométriques relevées sur le terrain.
> Ils sont à **remplacer par les coordonnées de l'enquête ONSR** dès que celles-ci sont disponibles.

Chaque fichier est une Feature GeoJSON (LineString orientée du PK de début vers le PK de fin),
produite par `npm run export-trace`. Le tracé est calculé sur OpenStreetMap par le serveur public OSRM.

## Sources

Date de l'import : 2026-12-15. Coordonnées en latitude,longitude. Aucun point de passage (`--via`) n'a été nécessaire.

| Fichier | Route (classe) | PK début → fin | Lieu de départ | Départ | Lieu d'arrivée | Arrivée | Longueur du tracé | Attendu | Écart |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `RN1_Gabes-Medenine.geojson` | RN1 Gabès-Médenine (RN) | 452.1 → 476.7 | limite des gouvernorats Gabès/Médenine, sur la RN1 | 33.513679,10.341136 | jonction RN1/RN19, centre de Médenine | 33.34345,10.49115 | 24,95 km | 24,60 km | 1,41 % |
| `RN1_Medenine-Hassi_Amor.geojson` | RN1 Médenine-Hassi Amor (RN) | 482.6 → 494.8 | point de la RN1 situé 12,2 km avant Hassi Amor | 33.342864,10.494871 | Hassi Amor | 33.363275,10.617964 | 12,20 km | 12,20 km | 0,00 % * |
| `RN19.geojson` | RN19 (RN) | 0 → 10.4 | jonction avec la RN1 à Médenine (PK 0) | 33.34329,10.49076 | point situé à 10,4 km sur la RN19, direction Tataouine | 33.253855,10.461599 | 10,40 km | 10,40 km | 0,00 % * |

\* Écart nul **par construction** : le point de départ (RN1 Médenine-Hassi Amor) ou d'arrivée (RN19) est déduit de la
longueur du rapport. Seul l'écart de la RN1 Gabès-Médenine est une vraie mesure.

La RN1 est importée en **deux routes**, comme dans le tableau 1 du rapport : le saut de numérotation
PK 476.7 → 482.6 à Médenine n'est pas une distance de route.

**Part des points à moins de 30 m d'une voie OSM portant la référence de la route : pas encore mesurée.**
Lancez `npm run verifier-trace -- --route "<nom>" --ref "<valeur du tag ref>"`. Les valeurs de `ref` rencontrées
dans la zone sont `RN1`, `RN19`, `RN1-RN19` (rond-point de Médenine), `RN 1 طو` et `RN 19 طو`.

## Contrôles restant à faire

- Le PK 467.9 de la RN1 Gabès-Médenine tombe en 33.397416,10.427919 ; il doit tomber à Tejra, lieu absent d'OpenStreetMap.
- Le PK 0.5 de la RN19 tombe en 33.339851,10.487488 (contrôlé visuellement en zone urbaine dense).

## Routes en attente

| Route | Classe | PK début → fin | Remarque |
| --- | --- | --- | --- |
| RL941 | RL | 19.7 → 29.4 | mise de côté jusqu'aux données de l'enquête ONSR |
