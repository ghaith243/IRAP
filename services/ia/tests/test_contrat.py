"""Vérifie que les attributs Python sont identiques à ceux du paquet partagé TypeScript."""

import re
from pathlib import Path

import pytest

from app.attributs import ATTRIBUTS

FICHIER_TS = Path(__file__).resolve().parents[3] / "packages" / "shared" / "src" / "attributs.ts"


@pytest.mark.skipif(not FICHIER_TS.exists(), reason="paquet partagé absent (image Docker)")
def test_attributs_identiques_au_paquet_partage():
    source = FICHIER_TS.read_text(encoding="utf-8")
    trouves = re.findall(r"(\w+): \{\s*libelle: '[^']*',\s*valeurs: \[([^\]]*)\]", source)
    attributs_ts = {code: re.findall(r"'([^']+)'", valeurs) for code, valeurs in trouves}
    assert attributs_ts == ATTRIBUTS
