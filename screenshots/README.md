# Captures de la vérification navigateur

Captures originales réalisées le 9 décembre 2026 dans Chromium 133, via [le scénario QA](../qa/browser.cjs), sur une pile de démonstration native Linux : Keycloak 19.0.3, Angular et les deux services Spring. Les utilisateurs et les données affichés sont fictifs. Les captures ne montrent ni mots de passe, ni jetons, ni secrets client. Elles ne constituent pas une vérification de Docker Desktop sous Windows.

| Capture | Observation |
|---|---|
| [01 – Connexion](01-connexion-keycloak.png) | Page Keycloak du realm, champs vides. Le scénario vérifie Authorization Code + PKCE S256 et la réponse du serveur sans exposer les paramètres sensibles. |
| [02 – Alice](02-alice-clients.png) | Le rôle USER donne accès à Clients et Commandes ; le menu Produits n’est pas affiché. |
| [03 – Alice](03-alice-acces-produits-refuse.png) | Accès direct à la route Produits refusé par le garde Angular. |
| [04 – Sara](04-sara-inventaire.png) | ADMIN + USER : produits et stocks réels de la base de démonstration. |
| [05 – Sara](05-sara-commandes-creation.png) | La création d’une commande fictive aboutit à HTTP 201. |
| [06 – Sara](06-sara-detail-inventaire.png) | Le service Commandes enrichit le détail avec le produit et le stock obtenus d’Inventaire. |
| [07 – Nadir](07-nadir-acces-refuse.png) | Connexion réussie, aucun rôle métier, accès refusé aux routes protégées. |
| [08 – Déconnexion](08-session-deconnectee.png) | Retour à l’accueil sans rôle ni session ; le scénario vérifie la requête de déconnexion et le retour du formulaire lors de la prochaine connexion. |
| [09 – Console : clients](09-console-clients.png) | Clients de démonstration du realm `bdcc-realm`. Les onglets Credentials ne sont pas affichés. |
| [10 – Console : rôles](10-console-roles.png) | Rôles métier ADMIN et USER présents dans le realm. |
| [11 – Console : utilisateurs](11-console-utilisateurs.png) | Alice, Sara et Nadir sont les comptes fictifs du realm ; les adresses utilisent le domaine réservé `example.invalid`. |

[12 – Docker sous Windows](12-docker-smoke.png) : rendu de la sortie réelle
de Docker Compose, du smoke test Python et du parcours Edge. Les quatre
services sont démarrés, Angular répond HTTP 200, les 24 contrôles HTTP
réussissent et les trois comptes terminent leur parcours. Ce rendu n’est pas
une capture de l’interface graphique Docker Desktop.
