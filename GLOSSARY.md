# Loup-Garou : la nuit des secrets

Le jeu se joue en arrière-plan d'une soirée. Un écran partagé sert de salle de jeu. Un confessionnal vidéo est intégré.

## Language

**Partie**:
Une soirée de jeu, de son lancement à la révélation des rôles. Elle a un code à 4 lettres et un mot de passe MJ qui vivent autant qu'elle.
_Avoid_: session, room

**MJ**:
Le maître du jeu. Il résout les manches, répond aux enquêtes et corrige les erreurs.
_Avoid_: admin, host (réservé à l'ordinateur, voir Hôte)

**Hôte**:
L'ordinateur ou la tablette partagé qui garde la partie dans son navigateur. Il est la source de vérité.
_Avoid_: serveur

**Salle de jeu**:
L'écran partagé où les joueurs choisissent leur nom, tapent leur PIN, puis votent et agissent.

**Tableau du MJ**:
La vue protégée par le mot de passe MJ, sur l'hôte ou sur un deuxième appareil.

**PIN**:
Le code à 4 chiffres d'un joueur, choisi à sa première visite. Il cache son rôle aux autres.

**Manche**:
La période entre deux résolutions. Il y en a 3, puis le conseil final.

**Cloche**:
Le moment où le MJ ferme la manche. Votes et actions se ferment, le MJ résout.

**Intervention**:
Un des 5 moments de la partie où le MJ parle aux joueurs, marqué par une cloche (le jeu commence, fin de chaque manche, conseil final).
_Avoid_: pour une réparation d'erreur (voir Correction)

**Correction**:
Une action du MJ qui répare une erreur : annuler un événement, changer le rôle ou le camp d'un joueur, ajuster une vie, accorder une action en plus, ajouter un joueur en retard.
_Avoid_: intervention, triche

**Fin de partie**:
Le moment où le MJ termine la partie pour de bon (onglet Fin de partie). Les votes et actions se ferment. Le résultat, un message de victoire et des informations s'affichent dans la salle de jeu et sur l'écran de la maison. Rouvrable.
_Avoid_: clôture, conclusion (réservé au résultat et aux notes du récap)

**Classement**:
La page `#/classement`, ouverte à tous. Elle garde, sur l'ordinateur hôte, les victoires, défaites, fois loup et rôles joués de chaque joueur, partie après partie. Elle se met à jour à la fin d'une partie.
_Avoid_: leaderboard, scores

**Résolution**:
Les 7 étapes dans l'ordre des règles. L'app rassemble les actions, le MJ confirme chaque perte de vie.

**Événement**:
Une ligne du journal. L'état de la partie est ce journal. Un événement annulé reste visible (barré).
_Avoid_: action (réservé au pouvoir joué par un joueur)

**Bulletin**:
Un vote d'un joueur. Chaque joueur en a un nombre fixé par manche.

**Rumeur**:
Un message anonyme. L'auteur n'est jamais enregistré.

**Écran de la maison**:
Une vue en lecture seule (`#/ecran`) pour un grand écran. Elle montre ce que les villageois peuvent savoir : vies, manche, temps, annonces publiées.
_Avoid_: dashboard, spectateur

**Partie sans MJ** (bêta):
Une partie où l'hôte sonne les cloches et résout les manches tout seul (`config.auto`, `src/game/auto.js`). Pas de tableau du MJ, pas de mot de passe. Tout le monde joue.
_Avoid_: mode automatique, solo

**Vif d'or**:
Quête permanente. Un objet caché dans la maison. Le premier qui le trouve gagne un bonus du village à usage unique, en secret ou en public.
_Avoid_: quête de manche

**Confession**:
Un clip vidéo court enregistré par un joueur pendant la partie, libre ou après un vote.

**Manifeste de montage**:
Le fichier `manifest.json` du ZIP des confessions : pour chaque clip, joueur, rôle, manche, heure, contexte, consentement et note du MJ.

## Confessionnal libre

**Guest name**:
The name attached to a **Clip** and used to group that guest’s recordings.
_Avoid_: account, user account

**Clip**:
A guest’s saved video, limited to 30 seconds in the free confessional (15 seconds for a **Confession** in a game) and stored in the browser under its **Guest name**.
_Avoid_: take, recording (after it has been saved)

**Confessional name**:
The default label used for a **Clip** when no **Guest name** is selected.
_Avoid_: anonymous, guest account

**AI package**:
A downloadable archive of saved **Clips** that the host can manually send to an external montage service.
_Avoid_: automatic upload

**Montage**:
The edited video assembled from **Clips** by an external AI service and brought back into the app for preview.
_Avoid_: compilation
