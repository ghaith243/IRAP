"""Service IA de la plateforme iRAP Médenine.

Sprint 0 (story TS-05) : modèle SIMULÉ. Il respecte exactement le contrat du futur vrai modèle
(EfficientNet ou MobileNet exporté en ONNX, story IA-204), ce qui permet de coder la validation
et le calcul des étoiles sans attendre l'entraînement.

Les valeurs renvoyées sont tirées au hasard, mais toujours les mêmes pour une même image
(le tirage dépend de l'empreinte de l'image) : les tests et les démos sont reproductibles.
"""

import hashlib
import random

from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.attributs import ATTRIBUTS

MODE = "simule"
VERSION_MODELE = "simule-0.1"

app = FastAPI(
    title="Service IA · iRAP Médenine",
    version="0.1.0",
    description="Propose les 8 attributs de la route à partir d'une photo. Sprint 0 : modèle simulé.",
)


class ValeurProposee(BaseModel):
    value: str = Field(description="Valeur proposée, toujours dans la liste autorisée de l'attribut")
    confidence: float = Field(ge=0, le=1, description="Score de confiance entre 0 et 1")


class Prediction(BaseModel):
    modelVersion: str
    attributes: dict[str, ValeurProposee]


class Sante(BaseModel):
    status: str
    mode: str
    modelVersion: str


def predire_simule(image: bytes) -> Prediction:
    """Tirage reproductible : même image, même résultat."""
    tirage = random.Random(hashlib.sha256(image).hexdigest())
    attributs = {
        code: ValeurProposee(value=tirage.choice(valeurs), confidence=round(tirage.uniform(0.5, 0.99), 2))
        for code, valeurs in ATTRIBUTS.items()
    }
    return Prediction(modelVersion=VERSION_MODELE, attributes=attributs)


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
    return predire_simule(contenu)
