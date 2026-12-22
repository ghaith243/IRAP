import json
from pathlib import Path

# Seuil minimal de précision (à ajuster avec l'équipe après US-210)
SEUIL_PRECISION_MIN = 0.75


def charger_precisions(chemin_rapport: str = "ml/rapport_evaluation.json") -> dict[str, float]:
    """Charge les précisions mesurées par attribut depuis le rapport d'évaluation."""
    p = Path(chemin_rapport)
    if not p.exists():
        return {}
    with open(p, encoding="utf-8") as f:
        data = json.load(f)
    return {
        attr: float(metrics.get("precision", 0.0))
        for attr, metrics in data.get("attributs", {}).items()
    }


def appliquer_plan_b(predictions: dict, precisions: dict[str, float] | None = None, seuil: float = SEUIL_PRECISION_MIN) -> dict:
    """
    Ajoute un indicateur de plan B pour chaque attribut prédit :
    - 'fiable' si la précision mesurée >= seuil
    - 'plan_b_manuel' si la précision < seuil ou non encore mesurée
    """
    if precisions is None:
        precisions = charger_precisions()

    resultat = {}
    for attr, val in predictions.items():
        prec = precisions.get(attr)
        if prec is None:
            statut = "non_evalue"
            plan_b = True
        elif prec < seuil:
            statut = "plan_b_manuel"
            plan_b = True
        else:
            statut = "fiable"
            plan_b = False

        resultat[attr] = {
            "prediction": val,
            "precision_mesuree": prec,
            "statut_ia": statut,
            "plan_b": plan_b,
        }
    return resultat