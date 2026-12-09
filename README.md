# TP Keycloak 19 · version alignée sur la démonstration du cours

La partie 1 couvre l’administration du realm et les essais Postman. La partie 2
reprend le découpage e-commerce du cours : un service **inventaire**, un service
**commandes** et une interface **Angular**. Le découpage suit le [dépôt du professeur](https://github.com/mohamedYoussfi/spring-angular-keycloak-master-IIBDCC) : deux applications Spring Boot, deux bases H2 en mémoire, OpenFeign avec transmission du jeton, et routes Angular protégées. Les données sont fictives. Les vidéos n’ont pas pu être transcrites ; l’alignement se fonde sur les consignes écrites et les sources publiées du cours.

> **TP local uniquement.** La version 19.0.3 est imposée par le cours. Le mode de
> développement, HTTP local et les identifiants de démonstration ne doivent
> jamais être exposés. Le flux mot de passe est réservé à Postman pour suivre le
> TP et ne doit pas être utilisé dans une application réelle. Pour Angular :
> code d’autorisation et PKCE S256, sans secret dans le navigateur.

## Objectifs et technologies

Le TP montre comment laisser Keycloak gérer l’identité, comment faire respecter
les rôles par les API même sans Angular, et comment propager le jeton sur un
appel interne. Il utilise **Keycloak 19.0.3**, **Java 17**, **Spring Boot 3.5.8**,
Spring Security OAuth2 Resource Server, Spring Cloud OpenFeign, H2, **Angular 20**,
`keycloak-angular`, Nginx, Docker Compose et Postman/Newman.

```mermaid
flowchart LR
  B["Navigateur · Angular"] <-->|"OIDC : code + PKCE S256"| K["Keycloak 19 · bdcc-realm"]
  P["Postman · TP local"] -->|"Password, Refresh, Client Credentials"| K
  B -->|"Bearer"| N["Nginx · proxy local"]
  P -->|"Bearer"| N
  N --> I["Inventaire · Spring + H2"]
  N --> O["Commandes · Spring + H2"]
  O -->|"OpenFeign · même Bearer"| I
  I -.->|"Clés publiques JWKS"| K
  O -.->|"Clés publiques JWKS"| K
```

## 1. Démarrage sur Windows (PowerShell)

Prérequis : Docker Desktop en mode conteneurs Linux et Postman. Le premier
démarrage télécharge les images et les dépendances de compilation. Décompresser
le ZIP ou cloner ce dépôt, puis ouvrir PowerShell dans le dossier qui contient `compose.yaml`.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose config --quiet
docker compose pull keycloak
docker compose up --build -d
docker compose ps
docker compose logs --tail 50 keycloak
```

Choisir son mot de passe admin local dans `.env` avant le premier démarrage,
puis attendre la fin de l’import. Utiliser exactement `localhost` dans le
navigateur : le changer en `127.0.0.1` change l’origine et les URL de redirection.

| Où | URL |
| --- | --- |
| Console d’administration | http://localhost:18080/admin/ |
| Configuration OIDC | http://localhost:18080/realms/bdcc-realm/.well-known/openid-configuration |
| Angular | http://localhost:14200/ |

Le compte `tp-admin` est créé au premier démarrage dans `master`. Il est
distinct de `alice`, `sara` et `nadir` qui appartiennent au realm applicatif.
Le volume nommé `kc-state` conserve la configuration après arrêt. Il est monté
sur `/opt/keycloak/data`, accessible en écriture à Keycloak. Si tu avais déjà
rempli l’ancien volume `kc-data`, conserve-le et sauvegarde le realm avant de
passer au nouveau : aucun contenu n’est migré automatiquement. Si Keycloak démarre
mais ne réimporte pas un JSON modifié, c’est normal : il n’écrase pas un realm
existant. Modifier les paramètres dans la console. `docker compose down` arrête
le projet sans supprimer le volume ; ne pas ajouter `-v` pour garder le travail.
Si un port est occupé, libérer le port ou adapter ensemble l’URL de l’émetteur,
le port de l’UI, les redirections et la collection.

## 2. Partie 1 · configuration du realm

Dans la console, sélectionner **bdcc-realm**, pas **master**. L’import réalise
les étapes ci-dessous. Pour les refaire à la main, utiliser une instance ou un
realm de test séparé ; pour rejouer les scénarios fournis sans adaptation, les
identifiants doivent correspondre au realm importé et aux URL du projet.

1. **Créer le realm** `bdcc-realm`. Dans **Realm roles**, créer
   `USER` et `ADMIN`.
2. **Créer les clients OpenID Connect** :
   - `tp-postman` : public (*Client authentication Off*), *Direct access grants*
     activé ; pas de *Standard flow*. Uniquement pour le test Password + Refresh.
   - `tp-machine` : confidentiel (*Client authentication On*), *Service accounts
     roles* activé ; pas de *Standard flow* ni de *Direct access grants*.
     Le secret de l’import se trouve dans **Credentials**.
   - `ecom-client-ang` : public, *Standard flow* activé, *Direct access grants*
     désactivé ; URL exacte de redirection `http://localhost:14200/`, origine
     `http://localhost:14200`. Dans les réglages avancés, exiger PKCE `S256`.
     Autoriser aussi cette URL de retour après déconnexion et la redirection exacte `http://localhost:14200/silent-check-sso.html` pour le contrôle SSO silencieux.
3. **Définir l’audience des API**. Sur le scope dédié de chaque client, ajouter
   un mapper de type **Audience**, *Included Custom Audience* `tp-api`,
   *Add to access token* activé, *Add to ID token* désactivé. C’est une audience
   d’API, pas un secret ni un rôle.
4. **Créer les utilisateurs**. Dans **Users → Credentials**, définir un mot de
   passe non temporaire pour les comptes de démonstration. Dans **Role mapping**,
   affecter les rôles suivants. Pour le compte de service, passer par l’onglet
   **Service accounts roles** du client `tp-machine`.

| Compte de test | Rôles métier |
| --- | --- |
| alice | USER |
| sara | USER, ADMIN |
| nadir | Aucun |
| service-account-tp-machine | ADMIN (démonstration machine) |

### Import et export du realm

L’import automatique lit `keycloak/bdcc-realm-realm.json`. Pour vérifier la
portabilité sans toucher au volume actif, le script ci-dessous importe la
fixture dans une base vide, l’exporte, réimporte dans une autre base et vérifie
les noms attendus des rôles, comptes et clients. Les exports temporaires,
susceptibles de contenir des secrets, ne quittent pas le conteneur.

```powershell
$fixture = (Resolve-Path .\keycloak\bdcc-realm-realm.json).ProviderPath
$script = (Resolve-Path .\scripts\verify-realm-roundtrip.sh).ProviderPath
docker run --rm --network none --entrypoint /bin/bash `
  --mount "type=bind,source=$fixture,target=/tmp/tp-realm.json,readonly" `
  --mount "type=bind,source=$script,target=/tmp/tp-roundtrip.sh,readonly" `
  quay.io/keycloak/keycloak:19.0.3 /tmp/tp-roundtrip.sh /tmp/tp-realm.json
```

Pour sauvegarder un realm réel, arrêter d’abord Keycloak et utiliser
`kc.sh export --realm bdcc-realm --file <chemin-privé>` hors ligne. Conserver
le fichier en privé et l’exclure de Git. Un **Partial Export** dans la console
n’est pas une sauvegarde complète des utilisateurs.

### OAuth 2.0, OpenID Connect et JWT

OAuth 2.0 fournit un jeton d’accès pour appeler une ressource ; OpenID Connect
ajoute l’identité de l’utilisateur et, pour la connexion, un ID token. Notre
SPA redirige vers Keycloak, reçoit un code à usage unique et l’échange à
l’aide du vérificateur PKCE, sans secret de client dans Angular. Le refresh
token sert à renouveler la session côté Keycloak, pas à appeler Spring.

Un JWT signé a trois segments Base64URL : **en-tête** (algorithme, identifiant
de clé), **contenu** (émetteur, audience, dates, rôles) et **signature**. Un
jeton simplement décodé n’est pas jugé valide : les deux API vérifient
la signature avec les clés publiques JWKS, l’émetteur, l’audience, le type
`Bearer` et l’expiration. Les rôles `USER` et `ADMIN` du realm sont convertis
en autorités Spring `ROLE_USER` et `ROLE_ADMIN`. Un jeton invalide donne
**401** ; un jeton valide sans l’autorité requise donne **403**.

### Postman

Importer `postman/TP-Keycloak-19.postman_collection.json`, utiliser le client
de bureau. Dans un environnement **local** non partagé, renseigner `alice_password`,
`sara_password` et `machine_secret` avec les valeurs de l’instance de TP (ou
celles de la fixture locale si le realm a été importé sans modification).
Exécuter toutes les requêtes **dans l’ordre**. La requête 02
remplace le refresh token en mémoire ; relancer 01 si la session a expiré.
La requête « Client ID + secret » utilise HTTP Basic avec `tp-machine` et le secret de l’onglet
Credentials. Elle ne doit pas renvoyer de refresh token avec cette configuration.
Ne pas synchroniser, partager ni exporter une collection contenant des jetons
réels. Pour une capture, ne montrer que les claims sélectionnés dans la console
Postman et les statuts de réponse, jamais les jetons bruts ou les secrets.
Vider `access_token` et `refresh_token` dans les variables après le TP.

- **Access JWT** : utilisé dans `Authorization: Bearer …` ; regarder `iss`
  (émetteur), `aud` (destinataires), `azp` (client), `typ`, les rôles et
  la durée `exp - iat`. L’en-tête indique l’algorithme et l’identifiant de clé.
- **Refresh JWT** : envoyé au endpoint `/token`, pas à une API métier. Vérifier
  `typ = Refresh` et la durée. Le comparer à l’access JWT sans supposer que
  tous leurs claims sont identiques. Décoder du Base64URL n’est **pas** vérifier
  une signature. Ne pas coller les jetons sur un site tiers.
- **Réglages à modifier** : dans **Realm settings → Tokens**, changer *Access
  Token Lifespan* de 3 min à 90 s. Dans **Realm settings → Sessions** (ou onglet
  **Tokens** selon le thème de console), changer *SSO Session Idle* de 15 à
  5 minutes ; garder *SSO Session Max* à 1 h. Relancer 01 pour obtenir des
  jetons neufs. Renseigner `expected_access_ttl` à `90` et `expected_refresh_ttl` à
  `300` pour les assertions Postman. Le refresh est lié à la session (et à ses limites), pas au seul
  réglage de l’access token. *Revoke Refresh Token* est activé et *Refresh Token
  Max Reuse* vaut 0. Un refresh réussi remplace le jeton précédent.
  Remettre ensuite les réglages à 180 s et 15 min, et les variables à `180` et `900`.

## 3. Partie 2 · démonstration dans Angular

```text
Navigateur Angular / keycloak-angular  ── code + PKCE S256 ──> Keycloak 19
          │
          ├── Bearer → /api/products  → Inventory + H2
          └── Bearer → /api/orders/1  → Orders + H2
                                            └── OpenFeign + même Bearer
                                                 → Inventory /api/products/1
```

- **Inventory** expose le catalogue et le détail produit. **Orders** prend
  l’identifiant produit en base et appelle Inventory par OpenFeign pour enrichir
  la liste et le détail d’une commande. L’intercepteur Feign est limité à ce client, avec
  une URL interne configurée. Il ne reçoit pas de destination de l’utilisateur
  et ne journalise pas le jeton.
- Les deux applications valident signature, émetteur, expiration, audience et
  rôles. Entrer dans la vue Commandes ne donne pas automatiquement le droit de
  lire le catalogue : le détail d’un produit reste accessible à USER pour
  afficher la commande. Les règles côté serveur restent actives même quand
  l’interface n’est pas utilisée.
- **Angular** utilise `keycloak-angular`, `check-sso`, un garde de route et
  un intercepteur HTTP limité aux deux API du projet. Le SPA ne contient pas de
  secret et conserve les jetons en mémoire. La route Clients est une page de
  démonstration, comme dans le dépôt du cours.
- Les ports de cette adaptation sont distincts de ceux du cours pour éviter
  les conflits. Les dépendances Spring/Angular sont adaptées à la version de
  ce projet. La console H2 n’est pas exposée. Les commandes sont stockées
  dans H2 **en mémoire** : elles sont réinitialisées au démarrage.

| Action | Compte / résultat |
| --- | --- |
| Ouvrir `/api/products` sans jeton, ou avec un refresh JWT | 401 |
| Ouvrir le catalogue avec Alice (USER) | Route Angular refusée ; API 403 |
| Ouvrir Clients → Commandes → Commande 1 avec Alice | Détail 200, produit « Clavier » récupéré via Inventaire |
| Ouvrir le catalogue avec Sara (ADMIN + USER) | 200 |
| Créer une commande avec Sara | 201 ; action refusée à Alice (403) |
| Ouvrir `/orders` avec Nadir (aucun rôle) | Route Angular refusée ; API 403 |

1. Se connecter avec **Alice** et cliquer **Commandes → Commande 1** ; montrer
   le détail enrichi et le refus sur `/products`.
2. Se déconnecter. Avec **Sara**, ouvrir **Produits**, puis vérifier la
   création de commande depuis **Commandes**.
3. Confirmer le refus avec **Nadir** et exécuter les requêtes Postman.
4. Pour refaire la vérification de bout en bout, sans dépendance Python :

```powershell
py -3 tests/smoke.py
```

Le script crée une commande fictive, vérifie le produit retourné par Feign et
n’affiche ni jeton ni secret. Voir `VERIFICATION.md` pour les résultats.

## 4. Option sans Docker : distribution Keycloak et outils locaux

Pour suivre la vidéo de démarrage natif, télécharger **keycloak-19.0.3.zip**
depuis la [publication officielle Keycloak](https://github.com/keycloak/keycloak/releases/tag/19.0.3)
et l’extraire. Installer/utiliser **JDK 17** (notamment pour Keycloak 19), Maven
3.9 et Node 22.12+ si nécessaire. Depuis le dossier du TP, adapter `$KC` :

```powershell
$KC = "D:\outils\keycloak-19.0.3"
New-Item -ItemType Directory -Force "$KC\data\import" | Out-Null
Copy-Item .\keycloak\bdcc-realm-realm.json "$KC\data\import\"
$env:KEYCLOAK_ADMIN = "tp-admin"
$env:KEYCLOAK_ADMIN_PASSWORD = "Remplacer-par-un-mot-de-passe-local"
& "$KC\bin\kc.bat" start-dev --http-host=127.0.0.1 --http-port=18080 --hostname-url=http://localhost:18080 --import-realm
```

Dans d’autres terminaux, toujours à la racine du TP :

```powershell
# Terminal Inventaire (compile aussi les tests)
mvn -f services/pom.xml verify
java -jar services/inventory-service/target/inventory-service-2.0.0.jar --server.port=18081 --server.address=127.0.0.1
```

```powershell
# Terminal Commandes, après la compilation précédente
$env:INVENTORY_URL = "http://localhost:18081"
java -jar services/order-service/target/order-service-2.0.0.jar --server.port=18082 --server.address=127.0.0.1
```

```powershell
# Terminal Angular
Set-Location web
npm.cmd ci
npm.cmd start
```

Le serveur Angular utilise `proxy.conf.json` dans ce mode. Ne pas démarrer
Compose en parallèle : Keycloak et le frontend partageraient leurs ports.

## 5. Vérifier et présenter

```powershell
# Depuis la racine ; Java 17, Maven, Node et Python 3 pour ces vérifications :
mvn -f services/pom.xml verify
npm.cmd --prefix web ci
npm.cmd --prefix web run build
npm.cmd install --prefix qa --no-save --package-lock=false newman@6.2.2
node qa/newman.cjs
py -3 tests/smoke.py
```

Le [guide des tests JWT](tests/README.md) explique le scénario sur une instance
jetable pour un vrai jeton expiré. Les résultats et limites sont détaillés
dans [VERIFICATION.md](VERIFICATION.md).

### Captures et présentation

[Galerie complète et contexte des captures](screenshots/README.md).

![Écran de connexion Keycloak du royaume de démonstration](screenshots/01-connexion-keycloak.png)
![Accès aux produits refusé à Alice, qui a uniquement le rôle USER](screenshots/03-alice-acces-produits-refuse.png)
![Détail de la commande avec le produit et le stock récupérés depuis Inventaire](screenshots/06-sara-detail-inventaire.png)

**En soutenance (3 minutes).** Montrer d’abord le realm, ses trois clients et
ses rôles. Dans Postman, comparer les durées des deux jetons sans afficher leurs
valeurs, puis expliquer la rotation et la différence entre 401 et 403. Dans
Angular, montrer la commande d’Alice, le refus du catalogue, puis la création
de commande par Sara. Expliquer de quel service provient le stock et pourquoi
aucun secret de client n’est stocké dans Angular.

## Conclusion et comparaison au cours

Comme dans le [dépôt du professeur](ALIGNEMENT-COURS.md), deux services Spring
et un client Angular partagent le realm `bdcc-realm`. Le service Commandes
enrichit la liste et le détail via Inventaire en transmettant le jeton de
l’utilisateur. Les différences volontaires sont le proxy local, les ports
distincts, PKCE S256 et les contrôles d’audience et de signature explicites.
La page Clients reste une vue de démonstration. H2 garde les données durant
l’exécution seulement. Ce TP n’est pas un déploiement de production.

## Références

- [Vidéo Keycloak et Postman](https://www.youtube.com/watch?v=GkdfhMiok3c)
- [Spring / Angular, partie 1](https://www.youtube.com/watch?v=33B_nQgQaSs) et
  [partie 2](https://www.youtube.com/watch?v=YQRYMKbfJTA)
- [Dépôt de référence du cours](https://github.com/mohamedYoussfi/spring-angular-keycloak-master-IIBDCC)
- [Validation JWT dans Spring Security](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html)
- [Bonnes pratiques OAuth 2.0, RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.4)
