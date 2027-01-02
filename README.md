# Loup-Garou : la nuit des secrets

[![CI](https://github.com/jguipi/Loup-Garou-GN/actions/workflows/ci.yml/badge.svg)](https://github.com/jguipi/Loup-Garou-GN/actions/workflows/ci.yml)
[![Couverture](https://img.shields.io/endpoint?url=https%3A%2F%2Fjguipi.github.io%2FLoup-Garou-GN%2Fcoverage.json)](https://github.com/jguipi/Loup-Garou-GN/actions/workflows/pages.yml)
[![Version](https://img.shields.io/github/v/release/jguipi/Loup-Garou-GN?label=version)](https://github.com/jguipi/Loup-Garou-GN/releases)

Un Loup-Garou qui se joue en arrière-plan d'une soirée. Le contenu est en français.

**Projet de fans, non affilié.** Ce jeu gratuit n'est lié ni à *Blood on the Clocktower* (The Pandemonium Institute) ni aux *Loups-Garous de Thiercelieux* (Asmodée / Lui-même). Ces noms appartiennent à leurs propriétaires et ne servent qu'à dire d'où viennent les idées.

Un site publié sur GitHub Pages, sans serveur. Il s'ouvre sur **les règles**. L'app de jeu (React + Vite) est sous `/jeu/`, avec un gros bouton en haut de la page des règles.

| Route (après `/jeu/`) | Quoi |
| --- | --- |
| `#/` | Accueil : démarrer, reprendre, sauvegarder. |
| `#/nouvelle` | Assistant de lancement : mot de passe MJ, joueurs, rôles, horaires des cloches. |
| `#/salle` | **Salle de jeu**, sur l'ordinateur ou la tablette partagé. Les joueurs choisissent leur nom, tapent leur PIN, puis votent, jouent leur pouvoir, déposent une rumeur, lisent leurs messages et enregistrent une confession. L'écran public montre les vies, la manche et le temps avant la cloche. |
| `#/mj` | **Tableau du MJ** (mot de passe). Sur l'ordinateur partagé, ou sur un deuxième appareil avec le code de la partie. |
| `#/ecran` | **Écran de la maison** : vue en lecture seule pour un grand écran (vies, manche, temps avant la cloche, annonces du MJ, nombre de confessions). Entre le code de la partie, sans mot de passe. Jamais de rôle, de vote ni d'action. Sur l'ordinateur partagé, s'ouvre sans code. |
| `#/confessionnal` | Confessionnal libre (clips de 30 s, paquet ZIP pour un montage IA). |
| `/` (page d'accueil du site) | **Les règles** : scénarios, fiches et cartes à imprimer. C'est la page par défaut. Le bouton « Démarrer ou reprendre une partie » ouvre l'app. |

## URL pendant une partie

Adresse de base : `https://jguipi.github.io/Loup-Garou-GN/`. En local : `http://localhost:5173/`.

| URL | Appareil | Usage |
| --- | --- | --- |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/nouvelle` | Ordinateur partagé | Créer la partie, avant la soirée. |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/salle` | Ordinateur partagé | Salle de jeu. À garder ouverte toute la soirée. |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/mj` | Appareil du MJ | Tableau du MJ. Code de la partie et mot de passe. |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/ecran` | Grand écran (facultatif) | Écran de la maison. Code de la partie, sans mot de passe. |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/` | N'importe lequel | Accueil : reprendre une partie, restaurer une sauvegarde. |
| `https://jguipi.github.io/Loup-Garou-GN/jeu/#/confessionnal` | Tablette (facultatif) | Confessionnal libre, hors partie. |
| `https://jguipi.github.io/Loup-Garou-GN/` | N'importe lequel | Règles, fiches et cartes à imprimer. |

- **L'hôte :** l'onglet `#/salle` de l'ordinateur partagé garde la partie. S'il se ferme ou se met en veille, le MJ à distance et l'écran de la maison perdent la liaison.
- **Le code de la partie :** 4 lettres, affiché en haut de la salle. Le tableau du MJ à distance et l'écran de la maison le demandent.
- **Le réseau :** le MJ à distance et l'écran de la maison passent par PeerJS. Il faut Internet au moment de se connecter.
- **Partie sans MJ (bêta) :** seuls `#/salle` et `#/ecran` servent. `#/mj` refuse l'accès.

## Partie sans MJ (bêta)

Case « Jouer sans maître du jeu » au lancement. Pas de mot de passe ni de tableau du MJ. On choisit un scénario et on tape les noms : les rôles sont tirés au sort et cachés, même pour celui qui crée la partie. À chaque cloche, l'ordinateur partagé résout la manche seul (`src/game/auto.js`), annonce le bilan et une rumeur tirée parmi celles de la manche (puis toutes les rumeurs de la manche sont effacées, par des événements `void`), puis révèle les rôles à la fin. Après les manches 1 à 3 (seulement la manche 2 à moins de 7 joueurs), il propose aussi 2 quêtes (celles du scénario d'abord), avec leur ligne « Sans MJ » de `scenarios.md`. Le groupe choisit et note le résultat sur la salle, les choix secrets (bonus, avantage des loups, vote de l'équipe gagnante d'un duel) se font dans l'onglet Mon pouvoir, et l'app applique la récompense à la manche suivante. Pas de Vif d'or ni de corrections. Certains rôles n'ont aucun effet sans MJ : la liste est dans `game.md`, section 20. Fonction en test.

## Lancer

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # lance toute la suite de tests (Vitest) avec la couverture
npm run build      # dist/
```

La caméra et le PIN demandent HTTPS ou `localhost`. Pour tester sur un autre appareil, utilise le site publié.

## Déployer

Le site est à `https://jguipi.github.io/Loup-Garou-GN/` (règles) et `https://jguipi.github.io/Loup-Garou-GN/jeu/` (jeu). Un push sur `main` lance `.github/workflows/pages.yml` (test, build, publication). Dans GitHub : Settings, Pages, Source : **GitHub Actions**.

## Versions

La version est dans `package.json` (semver). Pour publier une version, qui apparaît dans « Releases » sur la page du dépôt :

```sh
npm version minor            # ou patch / major : change package.json, crée le commit et le tag vX.Y.Z
git push --follow-tags       # le workflow release.yml crée la release avec les notes
```

`.github/workflows/release.yml` refuse un tag qui ne correspond pas à `package.json`. Ne publie pas pendant une soirée (voir Déployer).

## Comment une partie fonctionne

1. Sur l'ordinateur partagé, **Démarrer une partie** : mot de passe MJ, noms, rôles, horaires. L'app affiche un code à 4 lettres.
2. Chaque joueur choisit son PIN à sa première visite. Le MJ peut le réinitialiser.
3. Le MJ suit la partie sur le même ordinateur, ou sur son propre appareil : **Tableau du MJ**, code + mot de passe. La liaison passe en direct d'un appareil à l'autre (PeerJS). Le serveur public de PeerJS sert seulement à les mettre en relation : il faut Internet au moment de se connecter.
4. **Écran de la maison :** ouvre `#/ecran` sur une télé ou un autre appareil, avec le code. Seules les annonces publiées par le MJ (annonce, rumeur publiée, Vif d'or en public) y apparaissent.
5. À chaque cloche, le MJ ferme la manche et la résout dans l'ordre des règles (onglet **Résolution**). L'app propose, le MJ confirme. Rien ne retire une vie sans clic du MJ.
6. **Corriger une erreur :** chaque événement a un bouton **Annuler**. Les actions et les votes annulés sont rendus au joueur.

## Confessions, montage et récap IA

Chaque confession garde, au moment de l'enregistrement : le joueur, son **rôle et son camp**, ses vies, la manche, l'heure, la durée, s'il vient de voter (et pour qui, combien de votes contre lui), les 5 derniers événements marquants, et son **accord pour le montage** (case à cocher avant de filmer). Le MJ peut noter dans son tableau ce qui se dit dans chaque clip.

- **Fin de partie, Télécharger les confessions (ZIP)** : les vidéos, `manifest.json` (tout ce qui précède, plus les rôles finaux et le résultat) et `LISEZMOI-montage.md` (consigne pour l'IA ou le monteur : respecter le consentement, garder les rôles pour la fin, utiliser les notes du MJ).
- **Créer le fichier récap pour l'IA (.md)** : consigne + données de la partie, avec des `highlights` détectés (blessures, éliminations, morts évitées, retournements, Vif d'or, votes marquants), un portrait par joueur (`playerStories`) et la `timeline` en phrases.

Les deux fichiers contiennent les rôles : à donner à l'IA après la révélation. Rien n'est envoyé automatiquement.

## Récupérer les vidéos après la partie

Les vidéos sont dans le navigateur de l'ordinateur partagé. Ne vide pas ses données avant de les avoir sorties.

Dans **Tableau du MJ, Fin de partie** (sur l'ordinateur partagé), **Télécharger les confessions (ZIP)** donne un seul fichier avec : les vidéos (`<prénom>/clip-….webm`), `manifest.json`, `LISEZMOI-montage.md` et `recap-ia.md`. Rien n'est envoyé nulle part : tu décides où le ranger. Ne le mets pas dans un dépôt public (vidéos d'invités, rôles secrets).

**Effacer après l'export.** Rien ne s'efface tout seul (un téléchargement peut échouer sans prévenir). Dans le même onglet, **Effacer de cet ordinateur** montre le dernier export et le nombre de vidéos jamais exportées :
- **Effacer les vidéos seulement** garde la partie (récap, journal) mais supprime les visages.
- **Effacer toute la partie** supprime aussi l'état, la copie de secours et les réglages locaux. Il faut taper `EFFACER`.
- S'il reste des vidéos jamais exportées, il faut taper `EFFACER` même pour le premier bouton.

Avant d'effacer : ouvre le ZIP pour vérifier qu'il contient tes clips, déplace-le hors du dossier Téléchargements (vidéos et rôles secrets, non chiffrés), et supprime les vieux fichiers `nuit-des-secrets-…json`. L'effacement ne touche pas l'appareil du MJ : sa copie de secours (sans vidéos, mais avec les rôles) reste là. Efface-la aussi avec **Effacer toute la partie** sur cet appareil.

## Le Vif d'or

Quête permanente : le MJ cache un objet dans la maison. Quand un joueur le rapporte, le MJ clique **🏅 Vif d'or trouvé** sur sa fiche (onglet Joueurs). Le joueur voit l'onglet Mon pouvoir s'enrichir : il choisit un bonus du village (Immunité, Soin, Œil du village, Double voix, Voile levé), une seule fois, **en secret** (le MJ seul le voit) ou **devant tout le monde** (annonce sur l'écran de la maison). Le MJ applique le bonus à la résolution.

## Sauvegarde et reprise

- La partie est enregistrée dans le navigateur de l'ordinateur partagé (IndexedDB) après chaque action. Recharger la page, ou redémarrer, reprend la partie.
- Un fichier de sauvegarde (JSON) est téléchargé à chaque cloche. **Accueil, Reprendre depuis un fichier** restaure la partie. Les vidéos ne sont pas dans ce fichier : télécharge-les avec **Fin de partie, Télécharger les confessions (ZIP)**.
- L'appareil du MJ garde aussi une copie de l'état (sans les vidéos), mise à jour à chaque changement tant qu'il est connecté. Si l'ordinateur partagé tombe : sur l'appareil du MJ, **Accueil, Copie de secours, Reprendre ici** fait de cet appareil le nouvel ordinateur partagé (les joueurs gardent leur PIN), ou **Télécharger la copie (JSON)** pour la restaurer ailleurs.
- Ne vide pas les données du navigateur pendant la soirée. Évite le mode privé.

## Limites connues

- Le mot de passe MJ et les PIN sont une porte d'entrée, pas une sécurité forte : les données sont lisibles dans le navigateur de l'ordinateur partagé.
- Les vidéos restent sur l'ordinateur partagé. Le MJ à distance voit seulement le nombre de confessions.
- Les PDF de `public/pdf/` sont des exports anciens. Réexporte-les depuis le site des règles.
- Les anciennes vidéos de la version avec serveur sont dans `confessionnal/recordings/` (ignoré par Git). Elles ne sont pas lues par l'app.

:)
