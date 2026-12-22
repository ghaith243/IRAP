import argparse
import csv
import random
from collections import defaultdict
from pathlib import Path


def extraire_trajet(nom_fichier: str) -> str:
    """Extrait le nom du trajet à partir de 'trajet1_matin_00012.jpg' -> 'trajet1_matin'."""
    return Path(nom_fichier).stem.rsplit("_", 1)[0]


def main():
    parser = argparse.ArgumentParser(description="Sépare un CSV d'annotations en train/val/test par trajet.")
    parser.add_argument("--entree", required=True, help="Chemin vers manifeste.csv ou annotations.csv")
    parser.add_argument("--sortie", required=True, help="Dossier où écrire train.csv, val.csv, test.csv")
    parser.add_argument("--seed", type=int, default=42, help="Graine aléatoire pour reproduire le découpage")
    args = parser.parse_args()

    dossier_sortie = Path(args.sortie)
    dossier_sortie.mkdir(parents=True, exist_ok=True)

    # 1. Lire le CSV et regrouper les lignes par trajet
    par_trajet = defaultdict(list)
    with open(args.entree, newline="", encoding="utf-8") as f:
        lecteur = csv.DictReader(f)
        colonnes = lecteur.fieldnames
        if not colonnes:
            raise ValueError("Le fichier CSV est vide ou sans en-tête.")
        # On cherche la colonne qui contient le nom de l'image
        col_image = next((c for c in ("image", "fichier", "filename", "nom", "path") if c in colonnes), colonnes[0])
        for ligne in lecteur:
            trajet = extraire_trajet(ligne[col_image])
            par_trajet[trajet].append(ligne)

    trajets = list(par_trajet.keys())
    random.Random(args.seed).shuffle(trajets)
    n = len(trajets)

    # 2. Répartition 70 % / 15 % / 15 % (avec au moins 1 trajet par groupe si possible)
    if n >= 3:
        n_train = max(1, round(n * 0.70))
        n_val = max(1, round(n * 0.15))
        if n_train + n_val >= n:
            n_train = n - 2
            n_val = 1
        train_t = trajets[:n_train]
        val_t = trajets[n_train : n_train + n_val]
        test_t = trajets[n_train + n_val :]
    elif n == 2:
        train_t, val_t, test_t = [trajets[0]], [trajets[1]], []
    else:
        train_t, val_t, test_t = trajets, [], []

    groupes = {"train": train_t, "val": val_t, "test": test_t}

    # 3. Écrire les 3 fichiers CSV
    for nom, liste_trajets in groupes.items():
        chemin = dossier_sortie / f"{nom}.csv"
        lignes = [ligne for t in liste_trajets for ligne in par_trajet[t]]
        with open(chemin, "w", newline="", encoding="utf-8") as f:
            ecrivain = csv.DictWriter(f, fieldnames=colonnes)
            ecrivain.writeheader()
            ecrivain.writerows(lignes)
        print(f"{nom:5s} : {len(liste_trajets)} trajet(s), {len(lignes)} image(s) -> {chemin}")


if __name__ == "__main__":
    main()