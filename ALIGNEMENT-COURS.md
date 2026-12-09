# Ce que reprend cette version du cours

Référence : [sources publiques de Mohamed Youssfi](https://github.com/mohamedYoussfi/spring-angular-keycloak-master-IIBDCC), en plus de l’énoncé. Les transcriptions YouTube n’ont pas pu être consultées. Ce document décrit les correspondances vérifiables dans le dépôt, pas le minutage des vidéos.

| Dans les sources de référence | Dans cette version |
| --- | --- |
| `inventory-service` et `order-service` Spring Boot, chacun avec H2 | Deux modules et processus exécutables. Catalogue et commandes en bases séparées, données fictives chargées au démarrage. |
| `InventoryRestClient` et `FeignInterceptor` | `InventoryClient` et `InventoryAuthorization`, dans le module Commandes. La liste et le détail enrichissent les lignes d’une commande à partir du service Inventaire. Le JWT courant est transmis uniquement au client Feign interne. |
| `bdcc-realm`, `ecom-client-ang`, intégration `keycloak-angular` avec `check-sso` | Mêmes identifiants et mécanismes, sur Keycloak 19.0.3 et avec PKCE S256. |
| Routes produits, clients, commandes et détail ; `ADMIN` pour produits, `USER` pour les autres | Même découpage des routes et rôles. La page Clients reste une démonstration, sans inventer de service. |
| Serveurs de ressources JWT et conversion des rôles | Validation dans chaque service, avec contrôles supplémentaires d’audience, d’émetteur et de type de jeton. |

Différences volontaires : ports locaux distincts, dépendances Spring et Angular plus récentes que le dépôt de référence, proxy local pour les API, console H2 non exposée et création d’une commande fictive ajoutée pour démontrer un vrai 403 côté serveur. Aucun déploiement n’est requis.
