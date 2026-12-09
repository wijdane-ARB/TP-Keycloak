"""Vérification locale; Python 3, aucun paquet. N'affiche pas de jeton."""
import base64
import json
import os
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ISSUER = "http://localhost:18080/realms/bdcc-realm"
INVENTORY = os.getenv("TP_INVENTORY", "http://localhost:14200")
ORDERS = os.getenv("TP_ORDERS", "http://localhost:14200")
TOKEN = ISSUER + "/protocol/openid-connect/token"
EXPECTED_TTL = int(os.getenv("TP_ACCESS_TTL", "180"))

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

def payload(token):
    body = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))

def api(base, path, expected, label, token=None, draft=None):
    headers = {"Authorization":"Bearer " + token} if token else {}
    if draft is not None:
        headers["Content-Type"] = "application/json"
    return http(base + path, expected, label=label, headers=headers,
                data=json.dumps(draft).encode() if draft is not None else None)

def main():
    metadata = http(ISSUER+"/.well-known/openid-configuration",200,label="Découverte OIDC")
    assert metadata["issuer"] == ISSUER
    alice = grant("mot de passe Alice",grant_type="password", client_id="tp-postman",
                  username="alice",password="Alice-TP-19!",scope="openid")
    a, r = (payload(alice[k]) for k in ("access_token","refresh_token"))
    assert a["typ"] == "Bearer" and "tp-api" in a["aud"] and a["iss"] == ISSUER
    assert a["exp"]-a["iat"] == EXPECTED_TTL and r["typ"] == "Refresh"
    print("OK claims Access/Refresh et durée configurée")
    updated = grant("actualisation",grant_type="refresh_token",client_id="tp-postman",refresh_token=alice["refresh_token"])
    assert updated["refresh_token"] != alice["refresh_token"]
    grant("ancien refresh refusé",400,grant_type="refresh_token",client_id="tp-postman",refresh_token=alice["refresh_token"])
    machine = grant("Client Credentials",grant_type="client_credentials",client_id="tp-machine",
                    client_secret="tp-machine-secret-local-only")
    assert "refresh_token" not in machine
    api(INVENTORY,"/api/products",401,"anonyme")
    api(INVENTORY,"/api/products",401,"refresh comme Bearer",updated["refresh_token"])
    api(INVENTORY,"/api/products",403,"catalogue réservé à ADMIN",updated["access_token"])
    api(INVENTORY,"/api/products/1",401,"détail produit sans jeton")
    api(INVENTORY,"/api/products",200,"inventaire compte de service",machine["access_token"])
    orders = api(ORDERS,"/api/orders",200,"commandes USER",updated["access_token"])
    assert len(orders) >= 2 and orders[0]["items"][0]["product"]["name"] == "Clavier"
    detail = api(ORDERS,"/api/orders/1",200,"Commandes → Inventaire via Feign",updated["access_token"])
    assert len(detail["items"]) == 2
    assert detail["items"][0]["product"] == {"id":1,"name":"Clavier","stock":12}
    api(ORDERS,"/api/orders/987654321",404,"commande inconnue",updated["access_token"])
    draft = {"productId":1,"quantity":1}
    api(ORDERS,"/api/orders",403,"écriture USER",updated["access_token"],draft)
    sara = grant("mot de passe Sara",grant_type="password",client_id="tp-postman",username="sara",password="Sara-TP-19!")
    api(INVENTORY,"/api/products",200,"catalogue ADMIN",sara["access_token"])
    api(ORDERS,"/api/orders",400,"quantité invalide",sara["access_token"],{"productId":1,"quantity":0})
    order = api(ORDERS,"/api/orders",201,"création ADMIN",sara["access_token"],draft)
    created = api(ORDERS,"/api/orders/"+str(order["id"]),200,"nouvelle commande enrichie",sara["access_token"])
    assert created["items"][0]["product"]["name"] == "Clavier" and created["items"][0]["quantity"] == 1
    nadir = grant("mot de passe Nadir",grant_type="password",client_id="tp-postman",username="nadir",password="Nadir-TP-19!")
    api(INVENTORY,"/api/products",403,"utilisateur sans rôle",nadir["access_token"])
    print("Toutes les vérifications ont réussi.")

if __name__ == "__main__":
    main()
