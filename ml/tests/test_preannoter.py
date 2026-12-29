import csv

import numpy as np
from PIL import Image

from preannoter import COLONNES, depuis_segmentation, preannoter, usagers_visibles

CLASSES = {0: "Road", 1: "Sidewalk", 2: "Guard Rail", 3: "Lane Marking - General"}


def test_usagers_visibles():
    assert usagers_visibles([("person", 0.9, 0.2)]) == "oui"
    assert usagers_visibles([("motorcycle", 0.8, 0.1)]) == "oui"
    assert usagers_visibles([("car", 0.99, 0.5), ("person", 0.4, 0.2), ("person", 0.9, 0.01)]) == "non"


def test_segmentation():
    carte = np.zeros((100, 100), dtype=int)
    assert depuis_segmentation(carte, CLASSES) == {"trottoir": "absent", "glissiere": "absente"}
    carte[50:, :10] = 1
    carte[40:60, 90:] = 2
    carte[60:, 49:51] = 3
    assert depuis_segmentation(carte, CLASSES) == {"trottoir": "present", "glissiere": "presente", "separation": "marquage_visible"}


def test_marquage_de_rive_ignore():
    carte = np.zeros((100, 100), dtype=int)
    carte[50:, :3] = 3
    assert "separation" not in depuis_segmentation(carte, CLASSES)


def test_csv_au_format_de_l_export(tmp_path):
    Image.new("RGB", (64, 36)).save(tmp_path / "trajet_00001.jpg")
    sortie = tmp_path / "p.csv"
    n, _ = preannoter(tmp_path, sortie, lambda image: {"trottoir": "absent"})
    lignes = list(csv.DictReader(sortie.open(encoding="utf-8")))
    assert n == 1
    assert list(lignes[0]) == ["fichier", *COLONNES]
    assert lignes[0]["trottoir"] == "absent" and lignes[0]["voies"] == ""