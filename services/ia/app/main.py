"""Service IA de la plateforme iRAP Médenine.

Sprint 4 (story IA-204 & US-211) : exécution du modèle EfficientNet-B0 multi-têtes exporté en ONNX
avec application de la règle du plan B selon la précision mesurée.
Respecte exactement le contrat d'API du service simulé (TS-05).
"""

import hashlib
import io
import random
from pathlib import Path

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image
from pydantic import BaseModel, Field

from app.attributs import ATTRIBUTS
from app.plan_b import appliquer_plan_b

CHEMIN_MODELE = Path(__file__).resolve().parent.parent / "models" / "irap_efficientnet_b0.onnx"
TAILLE_IMAGE = 224  # Adapte à 256 ou autre si ton entraînement Colab utilisait une autre taille

# Chargement du modèle ONNX au démarrage
session_onnx = None
input_name = None
output_names: list[str] = []

if CHEMIN_MODELE.exists():
    session_onnx = ort.InferenceSession(str(CHEMIN_MODELE), providers=["CPUExecutionProvider"])
    input_name = session_onnx.get_inputs()[0].name
    output_names = [o.name for o in session_onnx.get_outputs()]
    MODE = "onnx"
    VERSION_MODELE = "efficientnet-b0-onnx-1.0"
else:
    MODE = "simule"
    VERSION_MODELE = "simule-0.1"

app = FastAPI(
    title="Service IA · iRAP Médenine",
    version="1.0.0",
    description="Propose les 8 attributs de la route à partir d'une photo (modèle ONNX) avec règle du plan B.",
)


class ValeurProposee(BaseModel):
    value: str = Field(description="Valeur proposée, toujours dans la liste autorisée de l'attribut")
    confidence: float = Field(ge=0, le=1, description="Score de confiance entre 0 et 1")
    statut_ia: str = Field(default="non_evalue", description="fiable | plan_b_manuel | non_evalue (US-211)")
    plan_b: bool = Field(default=True, description="True si le valideur doit vérifier manuellement (US-211)")


class Prediction(BaseModel):
    modelVersion: str
    attributes: dict[str, ValeurProposee]


class Sante(BaseModel):
    status: str
    mode: str
    modelVersion: str


def softmax(logits: np.ndarray) -> np.ndarray:
    e_x = np.exp(logits - np.max(logits))
    return e_x / e_x.sum()


def preparer_image(contenu: bytes) -> np.ndarray:
    """Convertit les bytes d'une image en tenseur (1, 3, H, W) normalisé ImageNet."""
    img = Image.open(io.BytesIO(contenu)).convert("RGB").resize((TAILLE_IMAGE, TAILLE_IMAGE))
    x = np.array(img, dtype=np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    x = (x - mean) / std
    x = np.transpose(x, (2, 0, 1))[np.newaxis, ...]
    return x


def enrichir_avec_plan_b(brut: dict[str, dict]) -> dict[str, ValeurProposee]:
    """Applique la règle du plan B (US-211) et retourne le dict au format Pydantic."""
    analyse = appliquer_plan_b(brut)
    resultat: dict[str, ValeurProposee] = {}
    for attr, info in analyse.items():
        pred = info["prediction"]
        resultat[attr] = ValeurProposee(
            value=pred["value"],
            confidence=pred["confidence"],
            statut_ia=info["statut_ia"],
            plan_b=info["plan_b"],
        )
    return resultat


def predire_onnx(image: bytes) -> Prediction:
    x = preparer_image(image)
    sorties = session_onnx.run(output_names, {input_name: x})

    attributs_brut: dict[str, dict] = {}
    for nom_tete, sortie in zip(output_names, sorties):
        # Certains exports ONNX contiennent des têtes qui ne font pas partie du
        # contrat iRAP actuel (par ex. eclairage ou passage_pieton). Elles ne
        # doivent pas sortir de l'API ni être assimilées à un autre attribut.
        if nom_tete not in ATTRIBUTS:
            continue
        probs = softmax(sortie[0])
        idx_classe = int(np.argmax(probs))
        confiance = round(float(probs[idx_classe]), 2)

        valeurs_autorisees = ATTRIBUTS[nom_tete]
        if idx_classe < len(valeurs_autorisees):
            valeur = valeurs_autorisees[idx_classe]
        else:
            valeur = valeurs_autorisees[0]

        attributs_brut[nom_tete] = {"value": valeur, "confidence": confiance}

    attributs = enrichir_avec_plan_b(attributs_brut)
    # Le modèle embarqué ne prédit pas toujours les huit attributs du contrat.
    # Garder la réponse complète, avec un choix neutre qui impose une vérification.
    for code, valeurs in ATTRIBUTS.items():
        if code not in attributs:
            attributs[code] = ValeurProposee(
                value=valeurs[0],
                confidence=0.0,
                statut_ia="non_evalue",
                plan_b=True,
            )

    return Prediction(modelVersion=VERSION_MODELE, attributes=attributs)


def predire_simule(image: bytes) -> Prediction:
    """Fallback reproductible si le fichier ONNX n'est pas trouvé."""
    tirage = random.Random(hashlib.sha256(image).hexdigest())
    attributs_brut = {
        code: {"value": tirage.choice(valeurs), "confidence": round(tirage.uniform(0.5, 0.99), 2)}
        for code, valeurs in ATTRIBUTS.items()
    }
    return Prediction(modelVersion=VERSION_MODELE, attributes=enrichir_avec_plan_b(attributs_brut))


@app.get("/health", response_model=Sante)
def sante() -> Sante:
    return Sante(status="ok", mode=MODE, modelVersion=VERSION_MODELE)


@app.post("/predict", response_model=Prediction)
async def predire(image: UploadFile = File(description="Photo de la route (JPEG ou PNG)")) -> Prediction:
    if image.content_type and not image.content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Le fichier doit être une image (JPEG ou PNG)")
    contenu = await image.read()
    if not contenu:
        raise HTTPException(status_code=400, detail="Image vide")

    if session_onnx is not None:
        try:
            return predire_onnx(contenu)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Erreur lors de l'inférence ONNX : {e}")

    return predire_simule(contenu)
