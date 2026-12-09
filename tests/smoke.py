"""Vérification locale; Python 3, aucun paquet. N'affiche pas de jeton."""
import argparse
from pathlib import Path
import base64
import hashlib
import json
import os
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ISSUER = os.getenv("TP_ISSUER", "http://localhost:18080/realms/bdcc-realm")
INVENTORY = os.getenv("TP_INVENTORY", "http://localhost:14200")
ORDERS = os.getenv("TP_ORDERS", "http://localhost:14200")
TOKEN = ISSUER + "/protocol/openid-connect/token"
EXPECTED_TTL = int(os.getenv("TP_ACCESS_TTL", "180"))
DEMO_FIXTURE = Path(__file__).resolve().parents[1] / "keycloak" / "bdcc-realm-realm.json"

def demo_value(name, category):
    """Use the existing demo realm only; support a local environment override."""
    env = {"alice":"TP_ALICE_PASSWORD","sara":"TP_SARA_PASSWORD",
           "nadir":"TP_NADIR_PASSWORD","tp-machine":"TP_MACHINE_SECRET"}[name]
    override = os.environ.get(env)
    if override:
        return override
    fixture = json.loads(DEMO_FIXTURE.read_text(encoding="utf-8"))
    if category == "client":
        return next(c["secret"] for c in fixture["clients"] if c["clientId"] == name)
    user = next(u for u in fixture["users"] if u["username"] == name)
    return next(c["value"] for c in user["credentials"] if c["type"] == "password")


def http(url, expected, *, data=None, headers=None, label):
    try:
        r = urlopen(Request(url, data=data, headers=headers or {}), timeout=10)
    except HTTPError as error:
        r = error
    with r:
        if r.code != expected:
            raise AssertionError(f"{label}: HTTP {r.code} ; attendu {expected}")
        print(f"OK {r.code} {label}")
        return json.loads(r.read()) if 200 <= r.code < 300 else None

def grant(label, expected=200, **form):
    return http(TOKEN, expected, headers={"Content-Type":"application/x-www-form-urlencoded"},
                data=urlencode(form).encode(), label=label)

def b64url(segment):
    assert re.fullmatch(r"[A-Za-z0-9_-]+", segment), "Segment JWT base64url invalide"
    result = base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4))
    assert base64.urlsafe_b64encode(result).decode().rstrip("=") == segment, "Encodage JWT non canonique"
    return result

def decode_jwt(token):
    parts = token.split(".")
    assert len(parts) == 3, "Trois segments JWT attendus"
    header, claims = (json.loads(b64url(p)) for p in parts[:2])
    signature = b64url(parts[2])
    assert header["typ"] == "JWT" and header["kid"]
    assert claims["iss"] == ISSUER and claims["exp"] > claims["iat"], "Claims temporels ou émetteur invalides"
    return parts, header, claims, signature

def verify_jwt(token, keys):
    """Vérification locale RS256 avec la clé publique publiée par Keycloak."""
    parts, header, claims, signature = decode_jwt(token)
    assert header["alg"] == "RS256"
    candidates = [k for k in keys if k.get("kid") == header["kid"]
                  and k.get("alg") == "RS256" and k.get("use") == "sig" and k.get("kty") == "RSA"]
    assert len(candidates) == 1, "Clé de signature RS256 absente ou ambiguë"
    key = candidates[0]
    n, e = (int.from_bytes(b64url(key[k]), "big") for k in ("n", "e"))
    size = (n.bit_length() + 7) // 8
    sig = int.from_bytes(signature, "big")
    assert len(signature) == size and sig < n, "Signature RSA de taille ou de valeur invalide"
    actual = pow(sig, e, n).to_bytes(size, "big")
    digest = hashlib.sha256(".".join(parts[:2]).encode("ascii")).digest()
    digest_info = bytes.fromhex("3031300d060960864801650304020105000420") + digest
    padding_size = size - len(digest_info) - 3
    assert padding_size >= 8 and actual == b"\x00\x01" + b"\xff" * padding_size + b"\x00" + digest_info, (
        "Signature RS256 non vérifiée")
    return claims

def issuer_keys():
    metadata = http(ISSUER+"/.well-known/openid-configuration",200,label="Découverte OIDC")
    assert metadata["issuer"] == ISSUER
    jwks_url = ISSUER + "/protocol/openid-connect/certs"
    assert metadata["jwks_uri"] == jwks_url, "JWKS hors de l'émetteur prévu"
    return http(jwks_url,200,label="Clés publiques JWKS")["keys"]

def bad_signature(token):
    header, claims, signature = token.split(".")
    raw = bytearray(b64url(signature))
    raw[-1] ^= 1
    altered = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    return ".".join((header, claims, altered))

def api(base, path, expected, label, token=None, draft=None, authorization=None):
    headers = {"Authorization":"Bearer " + token} if token else {}
    if authorization is not None:
        headers["Authorization"] = authorization
    if draft is not None:
        headers["Content-Type"] = "application/json"
    return http(base + path, expected, label=label, headers=headers,
                data=json.dumps(draft).encode() if draft is not None else None)

def expiration():
    # Ce test ne modifie ni horloge, ni jeton, ni configuration du serveur.
    assert ISSUER.endswith("/realms/bdcc-expiry-test"), "Le test exige le realm jetable d'expiration"
    keys = issuer_keys()
    tokens = grant("jeton court réel de Keycloak", grant_type="password", client_id="tp-postman",
                   username="alice",password=demo_value("alice","user"))
    access = tokens["access_token"]
    claims = verify_jwt(access, keys)
    assert claims["typ"] == "Bearer" and "tp-api" in claims["aud"]
    assert claims["exp"] - claims["iat"] == 10, "Importer d'abord le fixture jetable à 10 secondes"
    assert time.time() < claims["exp"], "Le contrôle positif doit être effectué avant expiration"
    api(ORDERS,"/api/orders",200,"même jeton valide avant expiration",access)
    assert time.time() < claims["exp"], "Contrôle positif trop lent pour le jeton court"
    # JwtValidators.createDefaultWithIssuer utilise le JwtTimestampValidator de
    # Spring Security, qui tolère 60 s. Ajouter 2 s de marge afin de dépasser la tolérance.
    expiry_with_leeway = claims["exp"] + 60 + 2
    delay = expiry_with_leeway - time.time()
    assert 0 < delay <= 75, "Vérifier la synchronisation des horloges"
    print(f"Attente de l'expiration et des 60 s de tolérance ({delay:.0f} s).", flush=True)
    time.sleep(delay)
    assert time.time() >= expiry_with_leeway, "Le seuil temporel de la vérification n’est pas atteint"
    api(ORDERS,"/api/orders",401,"même jeton Keycloak après expiration réelle",access)

def main():
    keys = issuer_keys()
    alice = grant("mot de passe Alice",grant_type="password", client_id="tp-postman",
                  username="alice",password=demo_value("alice","user"),scope="openid")
    a = verify_jwt(alice["access_token"], keys)
    _, refresh_header, r, refresh_signature = decode_jwt(alice["refresh_token"])
    # Keycloak 19 vérifie son JWT interne HS256 avec un secret non publié dans JWKS.
    assert refresh_header["alg"] == "HS256" and len(refresh_signature) == 32
    assert a["typ"] == "Bearer" and "tp-api" in a["aud"] and a["iss"] == ISSUER
    assert a["exp"]-a["iat"] == EXPECTED_TTL and r["typ"] == "Refresh"
    assert a["azp"] == r["azp"] == "tp-postman"
    print("OK signature Access RS256, structure Refresh HS256, claims et durée configurée")
    updated = grant("actualisation",grant_type="refresh_token",client_id="tp-postman",refresh_token=alice["refresh_token"])
    assert updated["refresh_token"] != alice["refresh_token"]
    grant("ancien refresh refusé",400,grant_type="refresh_token",client_id="tp-postman",refresh_token=alice["refresh_token"])
    machine = grant("Client Credentials",grant_type="client_credentials",client_id="tp-machine",
                    client_secret=demo_value("tp-machine","client"))
    assert "refresh_token" not in machine
    api(INVENTORY,"/api/products",401,"anonyme")
    api(INVENTORY,"/api/products",401,"refresh comme Bearer",updated["refresh_token"])
    api(INVENTORY,"/api/products",403,"catalogue réservé à ADMIN",updated["access_token"])
    api(INVENTORY,"/api/products/1",401,"détail produit sans jeton")
    api(INVENTORY,"/api/products",200,"inventaire compte de service",machine["access_token"])
    api(ORDERS,"/api/orders",401,"signature invalide, contenu USER inchangé",bad_signature(updated["access_token"]))
    api(ORDERS,"/api/orders",401,"en-tête Bearer mal formé",authorization="Bearer not a token")
    orders = api(ORDERS,"/api/orders",200,"commandes USER",updated["access_token"])
    assert len(orders) >= 2 and orders[0]["items"][0]["product"]["name"] == "Clavier"
    detail = api(ORDERS,"/api/orders/1",200,"Commandes → Inventaire via Feign",updated["access_token"])
    assert len(detail["items"]) == 2
    assert detail["items"][0]["product"] == {"id":1,"name":"Clavier","stock":12}
    api(ORDERS,"/api/orders/987654321",404,"commande inconnue",updated["access_token"])
    draft = {"productId":1,"quantity":1}
    api(ORDERS,"/api/orders",403,"écriture USER",updated["access_token"],draft)
    sara = grant("mot de passe Sara",grant_type="password",client_id="tp-postman",username="sara",password=demo_value("sara","user"))
    api(INVENTORY,"/api/products",200,"catalogue ADMIN",sara["access_token"])
    api(ORDERS,"/api/orders",400,"quantité invalide",sara["access_token"],{"productId":1,"quantity":0})
    order = api(ORDERS,"/api/orders",201,"création ADMIN",sara["access_token"],draft)
    created = api(ORDERS,"/api/orders/"+str(order["id"]),200,"nouvelle commande enrichie",sara["access_token"])
    assert created["items"][0]["product"]["name"] == "Clavier" and created["items"][0]["quantity"] == 1
    nadir = grant("mot de passe Nadir",grant_type="password",client_id="tp-postman",username="nadir",password=demo_value("nadir","user"))
    api(INVENTORY,"/api/products",403,"utilisateur sans rôle",nadir["access_token"])
    print("Toutes les vérifications ont réussi.")

if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Exécuter sans -O : les assertions sont nécessaires.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expiry", action="store_true", help="Test opt-in sur un realm jetable à durée courte")
    options = parser.parse_args()
    expiration() if options.expiry else main()
