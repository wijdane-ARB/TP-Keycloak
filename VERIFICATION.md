# Vérifications réalisées · version cours

Tests exécutés sur Keycloak 19.0.3, JDK 17, les deux applications Spring Boot
(sources de cette archive), deux bases H2 et le serveur de développement Angular.
Les comptes et commandes sont fictifs ; aucun jeton brut n’a été conservé ici.

| Contrôle | Résultat |
| --- | --- |
| Maven `verify` | 6 tests unitaires JWT réussis et deux applications compilées. |
| Construction Angular | `npm run build` réussi ; avertissements CommonJS de l’adaptateur Keycloak. |
| Collection Postman via Newman | 14 requêtes et 20 assertions, aucun échec. |
| Script Python `tests/smoke.py` | Réussi : obtention des jetons, refresh, rejet d’un ancien refresh, accès par rôles, création et commandes enrichies. |
| Appel OpenFeign | Détail avec la session USER : 200, deux produits renvoyés. Détail produit direct sans jeton : 401. Après arrêt d’Inventaire : le détail Commandes renvoie 502, confirmant l’appel amont. |
| Parcours Chromium | Code + PKCE S256 et déconnexion pour Alice, Sara et Nadir. Alice ouvre Clients et le détail de commande sans accès au catalogue ; Sara lit le catalogue et crée une commande ; Nadir est bloqué sur Commandes. |
| Docker Compose | Configuration validée ; conteneurs non lancés. L’exécution de bout en bout a utilisé l’option sans Docker. |
| Réglages du realm | Access JWT 180 → 90 s et refresh JWT 900 → 300 s observés sur de nouveaux jetons. Valeurs initiales restaurées. |
