# Authentification (US-101) : décisions

Session = JWT HS256 (bibliothèque `jose`) dans le cookie httpOnly `irap_session` (SameSite=Strict, Path=/api, Secure si `COOKIE_SECURE=true`).
`exigerConnexion` relit l'utilisateur en base à chaque requête : `exigerRole` s'appuie sur ces rôles relus, jamais sur ceux du jeton.

Décisions prises, à rouvrir si le contexte change :

- **Proxy de confiance** : l'API ne lit `X-Forwarded-For` que s'il vient d'un réseau local ou privé (`trust proxy` = `loopback, linklocal, uniquelocal`), pour compter la vraie adresse derrière nginx sans qu'un client public puisse la falsifier ; un client local, lui, le pourrait.
- **Jeton non invalidé à la déconnexion** : un jeton copié reste valable jusqu'à son expiration (12 h par défaut) après un simple logout. Depuis US-102, un champ `versionJeton` (dans le compte et dans le jeton) tue les anciens jetons à chaque changement de mot de passe, de rôles ou désactivation (voir `docs/acces.md`) ; le logout, lui, ne l'incrémente pas.
- **Compteur d'essais en mémoire** : les 10 essais échoués par 15 min et par adresse IP sont comptés dans le processus de l'API, donc remis à zéro au redémarrage ; il faudra un stockage partagé si l'API tourne en plusieurs instances.
- **Secret obligatoire, vérifié au démarrage de l'API** (pas par `docker compose`) : `JWT_SECRET` manquant, de moins de 32 caractères ou resté à « remplacez-moi… » arrête l'API avec un message clair, mais `docker compose up -d mongo` fonctionne sans secret.
