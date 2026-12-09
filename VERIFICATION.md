# Vérification du TP Keycloak

Vérifications réalisées le 9 décembre 2026 avec des données de démonstration,
uniquement sur les instances locales du TP. Les captures ne contiennent ni
jetons bruts ni mots de passe. Voir [la galerie](screenshots/README.md).

| Vérification | Environnement | Résultat constaté |
|---|---|---|
| Compilation Spring et validation des JWT | Maven, Java 17 | 6 tests réussis ; compilation des deux services |
| Compilation de production Angular | Node / npm | Build réussi |
| Collection Postman | Newman 6.2.2, Keycloak 19.0.3 et Spring natifs | 16 requêtes, 37 assertions, 0 échec |
| Scénario HTTP / JWT | Python 3, pile native | 24 contrôles HTTP réussis ; signature RS256 de l’accès et structure HS256 du refresh vérifiées, rotation et refus 401/403 constatés |
| Expiration réelle | Realm natif jetable avec durée de 10 s | Même jeton signé : HTTP 200 avant expiration, 401 après expiration et la tolérance de 60 s de Spring |
| Durée des jetons | Keycloak de démonstration natif | Accès / refresh neufs : 180 / 900 s, puis 90 / 300 s après modification, puis retour à 180 / 900 s |
| Portabilité du realm | Keycloak 19.0.3 natif, bases H2 temporaires distinctes | Import, export, réimport, puis contrôle des rôles, utilisateurs et clients réussis |
| Navigateur | Chromium 133, Angular et Keycloak natifs | Code OIDC + PKCE S256, rôles des trois comptes, création et détail enrichi par Inventaire, déconnexion et reconnexion réussis |
| Démarrage Docker | Docker Desktop sous Windows, Compose | Build et quatre services démarrés après correction du volume Keycloak ; découverte OIDC et Angular HTTP 200 |
| Vérification Docker de bout en bout | Windows, Python 3 et Edge | 24 contrôles HTTP réussis ; connexion PKCE S256, droits et déconnexion validés pour Alice, Sara et Nadir |

## Rejouer les vérifications

Depuis la racine, sur une pile locale démarrée et avec les durées du realm par
défaut (180 / 900 s) :

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
mvn -f services/pom.xml verify
npm.cmd --prefix web ci
npm.cmd --prefix web run build
npm.cmd install --prefix qa --no-save --package-lock=false newman@6.2.2
node qa/newman.cjs
py -3 tests/smoke.py
```

Attendre que la découverte OIDC réponde avant Newman ou le smoke test.
Les scénarios créent uniquement des commandes fictives. Rejouer [le parcours
navigateur](qa/README.md) et [le scénario d’expiration](tests/README.md)
séparément ; ne pas importer le realm d’expiration dans l’instance du TP.
Les commandes d’import/export figurent dans le [README](README.md).

## Limites

Il s’agit d’une validation locale des scénarios du cours, pas d’une validation
pour la production. Les API métier utilisent ici des bases H2 en mémoire.
Le flux mot de passe s’exécute seulement dans le client Postman de
démonstration ; le navigateur utilise le code d’autorisation et PKCE. Le JWT
refresh HS256 est traité par Keycloak : ce test vérifie sa structure et son
comportement, pas sa signature avec un secret privé. Aucun jeton, fichier
`.env` local ou export d’un realm réel n’est fourni.
