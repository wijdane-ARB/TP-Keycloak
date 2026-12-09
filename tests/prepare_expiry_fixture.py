"""Génère un realm de test à importer sur une instance Keycloak isolée et jetable."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path, help="répertoire d'import de l'instance jetable")
args = parser.parse_args()
original = Path(__file__).resolve().parents[1] / "keycloak" / "bdcc-realm-realm.json"
fixture = json.loads(original.read_text(encoding="utf-8"))
fixture.update(realm="bdcc-expiry-test", displayName="Test local d'expiration", accessTokenLifespan=10)
args.directory.mkdir(parents=True, exist_ok=True)
target = args.directory / "bdcc-expiry-test-realm.json"
with target.open("x", encoding="utf-8") as output:
    json.dump(fixture, output, ensure_ascii=False, indent=2)
print(f"Fixture jetable écrit : {target}")
