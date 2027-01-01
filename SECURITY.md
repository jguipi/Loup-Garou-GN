# Sécurité

## Signaler une faille

Utilise le signalement privé de GitHub : onglet **Security**, puis **Report a vulnerability**. N'ouvre pas d'issue publique.

## Ce que l'app ne fait pas

- Elle n'a pas de serveur. Tout reste dans le navigateur (IndexedDB).
- Elle n'envoie jamais de vidéo ni de jeton nulle part. Le MJ télécharge lui-même l'export ZIP.
- Les joueurs n'utilisent jamais le réseau. Seuls l'hôte, le MJ et l'écran de la maison se parlent (PeerJS).

## Données sensibles

Ne publie jamais un export de partie réel (rôles secrets) ni des vidéos d'invités, ni dans une issue, ni dans une PR.
