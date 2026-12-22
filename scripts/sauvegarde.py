import shutil
from datetime import datetime
from pathlib import Path


def sauvegarder(dossier_photos: str = "data", dossier_backups: str = "backups"):
    horodatage = datetime.now().strftime("%Y%m%d_%H%M%S")
    cible = Path(dossier_backups) / f"backup_irap_{horodatage}"
    cible.mkdir(parents=True, exist_ok=True)

    # 1. Sauvegarder le dossier des données/photos s'il existe
    src_photos = Path(dossier_photos)
    if src_photos.exists():
        archive = shutil.make_archive(str(cible / "data_photos"), "zip", str(src_photos))
        print(f"Photos sauvegardées -> {archive}")
    else:
        print(f"Dossier '{dossier_photos}' introuvable, ignoré.")

    # 2. Sauvegarder toute base SQLite locale s'il y en a une
    for db in Path(".").rglob("*.db"):
        if "backups" not in db.parts and ".venv" not in db.parts:
            dest_db = cible / db.name
            shutil.copy2(db, dest_db)
            print(f"Base copiée -> {dest_db}")

    print(f"Sauvegarde terminée dans : {cible}")


if __name__ == "__main__":
    sauvegarder()