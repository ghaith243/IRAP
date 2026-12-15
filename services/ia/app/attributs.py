"""Les 8 attributs et leurs valeurs autorisées (cahier des charges, section 3.2).

Doit rester identique à packages/shared/src/attributs.ts : le test tests/test_contrat.py le vérifie.
"""

ATTRIBUTS: dict[str, list[str]] = {
    "glissiere": ["presente", "absente"],
    "obstacle": ["aucun", "ge_5m", "lt_5m"],
    "accotement": ["large", "etroit", "absent"],
    "separation": ["terre_plein", "marquage_visible", "marquage_efface"],
    "intersection": ["aucune", "giratoire", "t_ou_x"],
    "trottoir": ["present", "absent"],
    "pietons_cyclistes": ["oui", "non"],
    "voies": ["1", "2_plus"],
}
