# Vérifications de sécurité locales

`python tests/smoke.py` exécute le scénario sur la pile du TP en cours d'exécution. La signature RS256 du jeton d’accès est vérifiée avec la clé publique JWKS de l’émetteur local. La structure du jeton de rafraîchissement HS256 est vérifiée localement, puis le jeton est présenté à Keycloak, qui seul détient le secret et peut en valider la signature. Le scénario distingue notamment le rejet d'une signature modifiée de celui d'un en-tête Bearer mal formé. L'acceptation du jeton USER intact et le rejet de son dérivé sont vérifiés sur la même route. Aucun jeton n'est affiché.

Pour rejouer les contrôles Postman en console sans afficher les claims :

```powershell
npm.cmd install --prefix qa --no-save --package-lock=false newman@6.2.2
node qa/newman.cjs
```

`expected_refresh_ttl` contrôle la durée du jeton frais obtenu au 1er login (pas un
renouvellement d'une session entamée). L'ajuster si la durée de session est modifiée
pour le TP ; l'effacer pour désactiver cette seule assertion.


## Expiration réelle (opt-in)

1. Dans un dossier temporaire, exécuter `python tests/prepare_expiry_fixture.py <dossier-import>`. Le script ne touche pas au realm du TP et refuse d'écraser un fichier existant.
2. Importer ce fichier sur une **instance Keycloak jetable** avec un stockage vierge. Démarrer une instance de Commandes dédiée qui utilise cet émetteur (`TP_ISSUER`) et ses clés (`TP_JWKS`), et qui communique avec l'Inventaire dédié. Ce dernier doit utiliser le même émetteur et JWKS. Utiliser des ports libres et des volumes isolés, sans modifier la pile de travail.
3. En PowerShell, adapter les ports aux instances locales :
   ```powershell
   $env:TP_ISSUER = 'http://localhost:28080/realms/bdcc-expiry-test'
   $env:TP_ORDERS = 'http://localhost:24200'
   python tests/smoke.py --expiry
   ```
4. Le script contrôle la signature du jeton fourni par Keycloak, sa durée de 10 s et sa réussite initiale (200). Il attend ensuite au-delà de `exp` et de la tolérance Spring Security par défaut de 60 s, puis exige un 401 pour **le même jeton non modifié**. Lancer ce test avec des horloges synchronisées et des services prêts.
