"""Teste l'extraction sur une vidéo synthétique : 4 s de route qui défile, 3 s d'arrêt, 2 s floues."""

import csv
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from extraire_images import main  # noqa: E402

FPS = 10


def scene(decalage: int) -> np.ndarray:
    """Une « route » texturée qui défile : chaque seconde donne une image bien différente."""
    tirage = np.random.default_rng(7)
    texture = (tirage.random((720, 2000)) * 255).astype(np.uint8)
    morceau = texture[:, decalage : decalage + 1280]
    return cv2.cvtColor(morceau, cv2.COLOR_GRAY2BGR)


def fabriquer_video(chemin: Path) -> None:
    ecrivain = cv2.VideoWriter(str(chemin), cv2.VideoWriter_fourcc(*"MJPG"), FPS, (1280, 720))
    for i in range(4 * FPS):  # 4 s de défilement : 4 images nettes et différentes
        ecrivain.write(scene(i * 15))
    arret = scene(4 * FPS * 15)
    for _ in range(3 * FPS):  # 3 s à l'arrêt : 1 image gardée au plus, le reste en doublons
        ecrivain.write(arret)
    flou = cv2.GaussianBlur(scene(100), (61, 61), 25)
    for _ in range(2 * FPS):  # 2 s floues : écartées
        ecrivain.write(flou)
    ecrivain.release()


def test_extraction(tmp_path: Path) -> None:
    video = tmp_path / "trajet_test.avi"
    fabriquer_video(video)
    sortie = tmp_path / "images"

    assert main(["--entree", str(video), "--sortie", str(sortie)]) == 0

    with (sortie / "manifeste.csv").open(encoding="utf-8") as f:
        lignes = list(csv.DictReader(f))
    assert 4 <= len(lignes) <= 5  # 4 s de défilement (+ la première image de l'arrêt)
    assert all(l["trajet"] == "trajet_test" for l in lignes)
    assert all(float(l["temps_s"]) < 7 for l in lignes)  # rien de gardé dans la partie floue
    premiere = cv2.imread(str(sortie / lignes[0]["fichier"]))
    assert premiere.shape[1] == 1280


def test_entree_introuvable(tmp_path: Path) -> None:
    assert main(["--entree", str(tmp_path / "absent"), "--sortie", str(tmp_path / "x")]) == 1
