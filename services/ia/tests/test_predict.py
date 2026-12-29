from io import BytesIO

from PIL import Image
from fastapi.testclient import TestClient

from app.attributs import ATTRIBUTS
from app.main import MODE, VERSION_MODELE, app, output_names

client = TestClient(app)


def creer_image_test() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (32, 32), color=(80, 120, 160)).save(buffer, format="JPEG")
    return buffer.getvalue()


IMAGE = ("route.jpg", creer_image_test(), "image/jpeg")


def test_sante():
    reponse = client.get("/health")
    assert reponse.status_code == 200
    assert reponse.json() == {"status": "ok", "mode": MODE, "modelVersion": VERSION_MODELE}


def test_predict_renvoie_les_8_attributs_avec_des_valeurs_autorisees():
    reponse = client.post("/predict", files={"image": IMAGE})
    assert reponse.status_code == 200
    corps = reponse.json()
    assert set(corps["attributes"]) == set(ATTRIBUTS)
    for code, proposition in corps["attributes"].items():
        assert proposition["value"] in ATTRIBUTS[code]
        assert 0 <= proposition["confidence"] <= 1
        if MODE == "onnx" and code not in output_names:
            assert proposition["confidence"] == 0
            assert proposition["statut_ia"] == "non_evalue"
            assert proposition["plan_b"] is True


def test_predict_est_reproductible():
    premiere = client.post("/predict", files={"image": IMAGE}).json()
    seconde = client.post("/predict", files={"image": IMAGE}).json()
    assert premiere == seconde


def test_predict_refuse_un_fichier_qui_n_est_pas_une_image():
    reponse = client.post("/predict", files={"image": ("notes.txt", b"texte", "text/plain")})
    assert reponse.status_code == 415


def test_predict_refuse_une_image_vide():
    reponse = client.post("/predict", files={"image": ("vide.jpg", b"", "image/jpeg")})
    assert reponse.status_code == 400
