"""Pré-annote les images avec des modèles déjà entraînés (story IA-206).

  - détecteur COCO (personne, vélo, moto)      -> pietons_cyclistes
  - segmentation Mapillary Vistas              -> trottoir, glissiere, separation (marquage)

Le CSV a les colonnes de l'export d'annotation. Une case vide veut dire « pas de proposition » :
les autres attributs restent à saisir, et « marquage effacé » n'est jamais deviné.

    pip install -r ml/requirements-preannotation.txt
    py ml/preannoter.py --images data/images --sortie data/preannotations.csv

Les modèles sont téléchargés depuis Hugging Face au premier lancement. Sur processeur, comptez
plusieurs secondes par image : essayez d'abord avec --limite 20 et regardez les résultats.
"""

from __future__ import annotations

import argparse
import csv
import time
from pathlib import Path

import numpy as np

# Même ordre que packages/shared/src/attributs.ts (l'export d'annotation).
COLONNES = ["glissiere", "obstacle", "accotement", "separation", "intersection", "trottoir", "pietons_cyclistes", "voies"]
DETECTEUR = "facebook/detr-resnet-50"
SEGMENTATION = "facebook/mask2former-swin-large-mapillary-vistas-semantic"
USAGERS_COCO = {"person", "bicycle", "motorcycle"}

# Parts de l'image à partir desquelles un élément compte. Valeurs de départ, à régler sur vos images.
SEUIL_TROTTOIR = 0.01
SEUIL_GLISSIERE = 0.005
SEUIL_MARQUAGE = 0.003


def usagers_visibles(detections: list[tuple[str, float, float]], score_min: float = 0.7, hauteur_min: float = 0.03) -> str:
    """detections : (classe, score, hauteur de la boîte rapportée à celle de l'image)."""
    vus = any(c in USAGERS_COCO and s >= score_min and h >= hauteur_min for c, s, h in detections)
    return "oui" if vus else "non"


def depuis_segmentation(carte: np.ndarray, classes: dict[int, str]) -> dict[str, str]:
    """carte : numéro de classe de chaque pixel. Les noms sont ceux de Mapillary Vistas."""
    ids = {nom: i for i, nom in classes.items()}
    for nom in ("Sidewalk", "Guard Rail", "Lane Marking - General"):
        if nom not in ids:
            raise ValueError(f"Le modèle de segmentation ne connaît pas la classe « {nom} » : utilisez un modèle Mapillary Vistas.")
    part = lambda zone, nom: float((zone == ids[nom]).mean())
    h, l = carte.shape
    valeurs = {
        "trottoir": "present" if part(carte, "Sidewalk") >= SEUIL_TROTTOIR else "absent",
        "glissiere": "presente" if part(carte, "Guard Rail") >= SEUIL_GLISSIERE else "absente",
    }
    # Le marquage de séparation est cherché au centre bas de l'image, pour ignorer les lignes de rive.
    if part(carte[h // 2 :, l // 4 : 3 * l // 4], "Lane Marking - General") >= SEUIL_MARQUAGE:
        valeurs["separation"] = "marquage_visible"
    return valeurs


def charger_modeles(nom_detecteur: str, nom_segmentation: str):
    """Renvoie une fonction image -> valeurs proposées. Import tardif : torch n'est pas requis pour les tests."""
    import torch
    from transformers import AutoImageProcessor, AutoModelForObjectDetection, Mask2FormerForUniversalSegmentation

    prep_det = AutoImageProcessor.from_pretrained(nom_detecteur)
    det = AutoModelForObjectDetection.from_pretrained(nom_detecteur).eval()
    prep_seg = AutoImageProcessor.from_pretrained(nom_segmentation)
    seg = Mask2FormerForUniversalSegmentation.from_pretrained(nom_segmentation).eval()

    def proposer(image):
        taille = (image.height, image.width)
        with torch.no_grad():
            trouve = prep_det.post_process_object_detection(det(**prep_det(images=image, return_tensors="pt")), threshold=0.5, target_sizes=[taille])[0]
            carte = prep_seg.post_process_semantic_segmentation(seg(**prep_seg(images=image, return_tensors="pt")), target_sizes=[taille])[0]
        detections = [
            (det.config.id2label[int(c)], float(s), float(b[3] - b[1]) / image.height)
            for c, s, b in zip(trouve["labels"], trouve["scores"], trouve["boxes"])
        ]
        classes = {int(i): nom for i, nom in seg.config.id2label.items()}
        return {"pietons_cyclistes": usagers_visibles(detections), **depuis_segmentation(carte.cpu().numpy(), classes)}

    return proposer


def preannoter(dossier: Path, sortie: Path, proposer, limite: int | None = None) -> tuple[int, float]:
    """Écrit le CSV. Renvoie (nombre d'images, secondes de calcul par image)."""
    from PIL import Image

    images = sorted(p for p in dossier.iterdir() if p.suffix.lower() in {".jpg", ".jpeg"})[:limite]
    if not images:
        raise ValueError(f"Aucune image .jpg dans {dossier}")
    sortie.parent.mkdir(parents=True, exist_ok=True)
    debut = time.perf_counter()
    with sortie.open("w", newline="", encoding="utf-8") as f:
        ecrivain = csv.DictWriter(f, fieldnames=["fichier", *COLONNES], restval="", lineterminator="\n")
        ecrivain.writeheader()
        for n, chemin in enumerate(images, 1):
            with Image.open(chemin) as image:
                ecrivain.writerow({"fichier": chemin.name, **proposer(image.convert("RGB"))})
            print(f"{n}/{len(images)} {chemin.name}")
    return len(images), (time.perf_counter() - debut) / len(images)


def main() -> None:
    a = argparse.ArgumentParser(description="Pré-annotation des images d'entraînement (IA-206).")
    a.add_argument("--images", type=Path, default=Path("data/images"))
    a.add_argument("--sortie", type=Path, default=Path("data/preannotations.csv"))
    a.add_argument("--limite", type=int)
    a.add_argument("--detecteur", default=DETECTEUR)
    a.add_argument("--segmentation", default=SEGMENTATION)
    args = a.parse_args()
    n, secondes = preannoter(args.images, args.sortie, charger_modeles(args.detecteur, args.segmentation), args.limite)
    print(f"{n} image(s), {secondes:.1f} s de calcul par image -> {args.sortie}")


if __name__ == "__main__":
    main()