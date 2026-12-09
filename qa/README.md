# Vérification dans un vrai navigateur

Le script lance Chromium et utilise réellement Angular, Keycloak, le service Commandes et le service Inventaire. Il vérifie le flux Authorization Code + PKCE S256, la fin de la session SSO, les rôles des trois comptes fictifs et la création d’une commande (HTTP 201) dont le détail est enrichi par Inventaire. Il prend les captures au fil des assertions. Exécuter sur une instance locale de démonstration initialisée avec le realm du dépôt : le test crée une commande fictive.

Depuis la racine du dépôt, une fois la pile disponible sur les ports 14200 et 18080 :

```sh
npm install --prefix qa --no-save --package-lock=false playwright@1.62.1
npx --prefix qa playwright install chromium
node qa/browser.cjs
```

Par défaut, les captures vont dans `screenshots/`. Pour éviter de modifier les captures publiées, régler `TP_SCREENSHOTS` sur un dossier séparé. Avec les variables d’environnement `KEYCLOAK_ADMIN` et `KEYCLOAK_ADMIN_PASSWORD` de **l’instance locale de démonstration**, la console d’administration est également testée. Les captures montrent seulement les vues de liste du realm de démonstration ; ne pas exécuter contre des identités réelles. Le test ne publie ni mots de passe, ni JWT, ni traces réseau. Les captures d’interface montrent les résultats observés, pas une garantie de sécurité de production.

Le dernier environnement Linux de validation a utilisé Chromium 133 (`@sparticuz/chromium@133.0.0` avec `TP_CHROMIUM_MODULE` pointant vers ce module), Keycloak 19.0.3 en mode développement avec base éphémère, Angular et les deux microservices Spring natifs. La suite navigateur n’est pas une validation de Docker Desktop sur Windows.
