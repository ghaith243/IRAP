import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image


def pretraiter_image(chemin_image: Path, taille: tuple[int, int] = (224, 224)) -> np.ndarray:
    """Charge et normalise une image (ImageNet) pour EfficientNet-B0."""
    img = Image.open(chemin_image).convert("RGB").resize(taille)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    arr = (arr - mean) / std
    # HWC -> CHW -> NCHW
    arr = np.transpose(arr, (2, 0, 1))
    return np.expand_dims(arr, axis=0)


def calculer_metriques(y_true: list[str], y_pred: list[str]) -> dict:
    """Calcule accuracy, précision, rappel et F1 (macro) sans dépendre de scikit-learn."""
    n = len(y_true)
    if n == 0:
        return {"nb_images": 0, "accuracy": 0.0, "precision": 0.0, "rappel": 0.0, "f1": 0.0}

    exact = sum(1 for t, p in zip(y_true, y_pred) if t == p)
    classes = sorted(set(y_true) | set(y_pred))

    precisions, rappels, f1s = [], [], []
    for c in classes:
        vp = sum(1 for t, p in zip(y_true, y_pred) if t == c and p == c)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != c and p == c)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == c and p != c)

        prec = vp / (vp + fp) if (vp + fp) > 0 else 0.0
        rap = vp / (vp + fn) if (vp + fn) > 0 else 0.0
        f1 = (2 * prec * rap) / (prec + rap) if (prec + rap) > 0 else 0.0

        precisions.append(prec)
        rappels.append(rap)
        f1s.append(f1)

    return {
        "nb_images": n,
        "accuracy": round(exact / n, 4),
        "precision": round(sum(precisions) / len(classes), 4),
        "rappel": round(sum(rappels) / len(classes), 4),
        "f1": round(sum(f1s) / len(classes), 4),
    }


def main():
    parser = argparse.ArgumentParser(description="Évalue le modèle ONNX sur test.csv (US-210).")
    parser.add_argument("--modele", default="services/ia/models/irap_efficientnet_b0.onnx", help="Chemin du modèle ONNX")
    parser.add_argument("--csv", required=True, help="Chemin vers test.csv")
    parser.add_argument("--images", required=True, help="Dossier contenant les images de test")
    parser.add_argument("--sortie", default="ml/rapport_evaluation.json", help="Fichier JSON de sortie")
    args = parser.parse_args()

    dossier_images = Path(args.images)
    session = ort.InferenceSession(args.modele, providers=["CPUExecutionProvider"])
    nom_entree = session.get_inputs()[0].name
    noms_sorties = [o.name for o in session.get_outputs()]

    y_true_par_attr = defaultdict(list)
    y_pred_par_attr = defaultdict(list)
    nb_lignes = 0
    nb_manquantes = 0

    with open(args.csv, newline="", encoding="utf-8") as f:
        lecteur = csv.DictReader(f)
        colonnes = lecteur.fieldnames or []
        col_image = next((c for c in ("image", "fichier", "filename", "nom", "path") if c in colonnes), colonnes[0])
        # Toutes les autres colonnes sont considérées comme des attributs si elles correspondent aux sorties ONNX
        cols_attributs = [c for c in colonnes if c != col_image]

        for ligne in lecteur:
            chemin_img = dossier_images / ligne[col_image]
            if not chemin_img.exists():
                nb_manquantes += 1
                continue

            x = pretraiter_image(chemin_img)
            sorties = session.run(None, {nom_entree: x})
            nb_lignes += 1

            for idx, attr in enumerate(cols_attributs):
                if idx >= len(sorties):
                    break
                pred_idx = int(np.argmax(sorties[idx], axis=1)[0])
                y_true_par_attr[attr].append(str(ligne[attr]).strip())
                y_pred_par_attr[attr].append(str(pred_idx))

    rapport = {
        "modele": args.modele,
        "csv_test": args.csv,
        "images_evaluees": nb_lignes,
        "images_manquantes": nb_manquantes,
        "attributs": {},
    }

    print(f"\n=== Rapport d'évaluation ({nb_lignes} images évaluées, {nb_manquantes} manquantes) ===")
    for attr in y_true_par_attr:
        m = calculer_metriques(y_true_par_attr[attr], y_pred_par_attr[attr])
        rapport["attributs"][attr] = m
        print(
            f"- {attr:25s} | Acc: {m['accuracy']*100:5.1f}% | "
            f"Précision: {m['precision']*100:5.1f}% | Rappel: {m['rappel']*100:5.1f}% | F1: {m['f1']*100:5.1f}%"
        )

    chemin_sortie = Path(args.sortie)
    chemin_sortie.parent.mkdir(parents=True, exist_ok=True)
    with open(chemin_sortie, "w", encoding="utf-8") as f:
        json.dump(rapport, f, indent=2, ensure_ascii=False)
    print(f"\nRapport JSON sauvegardé dans : {chemin_sortie}")


if __name__ == "__main__":
    main()