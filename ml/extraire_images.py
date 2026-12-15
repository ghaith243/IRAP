"""Extrait les images d'entraînement des vidéos de trajets (story IA-205).

Pour chaque vidéo : une image par seconde (≈ une tous les 15 m à 50 km/h), redimensionnée
à 1280 px de large comme les photos de la collecte, en écartant :
  - les images floues (netteté trop faible : variance du laplacien) ;
  - les quasi-doublons (véhicule arrêté à un feu) : trop semblables à la dernière image gardée.

Le nom de la vidéo devient le nom du trajet : il sert ensuite à répartir les images en jeux
d'entraînement, de validation et de test sans jamais couper un trajet en deux (IA-207).

Exemples (Windows, depuis la racine du dépôt) :
    py ml/extraire_images.py --entree data/videos --sortie data/images
    py ml/extraire_images.py --entree data/videos/trajet_rn1_matin.mp4 --sortie data/images --intervalle 0.5
"""

from __future__ import annotations

import argparse
import csv
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

EXTENSIONS_VIDEO = {".mp4", ".mov", ".avi", ".mkv", ".m4v", ".3gp"}


@dataclass
class Bilan:
    lues: int = 0
    gardees: int = 0
    floues: int = 0
    doublons: int = 0


def nettete(image: np.ndarray) -> float:
    """Variance du laplacien sur une version réduite en gris : faible = image floue."""
    gris = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    largeur = 640
    if gris.shape[1] > largeur:
        gris = cv2.resize(gris, (largeur, int(gris.shape[0] * largeur / gris.shape[1])))
    return float(cv2.Laplacian(gris, cv2.CV_64F).var())


def vignette(image: np.ndarray) -> np.ndarray:
    """Petite version en gris (64 × 36) pour comparer deux images rapidement."""
    gris = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return cv2.resize(gris, (64, 36), interpolation=cv2.INTER_AREA).astype(np.float32)


def redimensionner(image: np.ndarray, largeur: int) -> np.ndarray:
    if image.shape[1] <= largeur:
        return image
    hauteur = int(round(image.shape[0] * largeur / image.shape[1]))
    return cv2.resize(image, (largeur, hauteur), interpolation=cv2.INTER_AREA)


def extraire_video(
    video: Path,
    sortie: Path,
    ecrivain: csv.writer,
    intervalle_s: float,
    largeur: int,
    seuil_nettete: float,
    seuil_doublon: float,
) -> Bilan:
    bilan = Bilan()
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        print(f"  ! impossible d'ouvrir {video.name}", file=sys.stderr)
        return bilan

    images_par_seconde = capture.get(cv2.CAP_PROP_FPS) or 30.0
    pas = max(1, int(round(images_par_seconde * intervalle_s)))
    trajet = video.stem
    precedente: np.ndarray | None = None
    indice = 0

    while True:
        ok, image = capture.read()
        if not ok:
            break
        if indice % pas == 0:
            bilan.lues += 1
            temps = indice / images_par_seconde
            score = nettete(image)
            if score < seuil_nettete:
                bilan.floues += 1
            else:
                petite = vignette(image)
                if precedente is not None and float(np.mean(np.abs(petite - precedente))) < seuil_doublon:
                    bilan.doublons += 1
                else:
                    precedente = petite
                    nom = f"{trajet}_{bilan.gardees:05d}.jpg"
                    cv2.imwrite(str(sortie / nom), redimensionner(image, largeur), [cv2.IMWRITE_JPEG_QUALITY, 85])
                    ecrivain.writerow([nom, trajet, f"{temps:.2f}", f"{score:.1f}"])
                    bilan.gardees += 1
        indice += 1

    capture.release()
    return bilan


def lister_videos(entree: Path) -> list[Path]:
    if entree.is_file():
        return [entree]
    return sorted(p for p in entree.iterdir() if p.suffix.lower() in EXTENSIONS_VIDEO)


def main(arguments: list[str] | None = None) -> int:
    lecteur = argparse.ArgumentParser(description="Extrait les images d'entraînement des vidéos de trajets.")
    lecteur.add_argument("--entree", required=True, type=Path, help="une vidéo ou un dossier de vidéos")
    lecteur.add_argument("--sortie", required=True, type=Path, help="dossier des images extraites")
    lecteur.add_argument("--intervalle", type=float, default=1.0, help="secondes entre deux images (défaut 1)")
    lecteur.add_argument("--largeur", type=int, default=1280, help="largeur maximale en pixels (défaut 1280)")
    lecteur.add_argument("--seuil-nettete", type=float, default=60.0, help="en dessous : image floue écartée")
    lecteur.add_argument("--seuil-doublon", type=float, default=4.0, help="en dessous : quasi-doublon écarté")
    args = lecteur.parse_args(arguments)

    if not args.entree.exists():
        print(f"Entrée introuvable : {args.entree}", file=sys.stderr)
        return 1
    videos = lister_videos(args.entree)
    if not videos:
        print(f"Aucune vidéo ({', '.join(sorted(EXTENSIONS_VIDEO))}) dans {args.entree}", file=sys.stderr)
        return 1

    args.sortie.mkdir(parents=True, exist_ok=True)
    manifeste = args.sortie / "manifeste.csv"
    nouveau = not manifeste.exists()
    total = Bilan()
    with manifeste.open("a", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.writer(fichier)
        if nouveau:
            ecrivain.writerow(["fichier", "trajet", "temps_s", "nettete"])
        for video in videos:
            print(f"- {video.name}")
            b = extraire_video(
                video, args.sortie, ecrivain, args.intervalle, args.largeur, args.seuil_nettete, args.seuil_doublon
            )
            print(f"  {b.gardees} gardées sur {b.lues} lues ({b.floues} floues, {b.doublons} quasi-doublons)")
            for champ in ("lues", "gardees", "floues", "doublons"):
                setattr(total, champ, getattr(total, champ) + getattr(b, champ))

    print(
        f"Total : {total.gardees} images gardées dans {args.sortie} "
        f"({total.floues} floues, {total.doublons} quasi-doublons écartés). Liste : {manifeste.name}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
