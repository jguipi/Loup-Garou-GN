# Repository Guidelines

## Structure du projet

`index.html` est le visualiseur autonome. Les règles et contenus en français se trouvent dans `game.md`, `scenarios.md`, `fiche-joueur.md`, `fiche-mj.md` et `cartes.md`. Le dossier `pdf/` contient les exports imprimables de ces documents. Les guides de tiers restent en local dans `reference/` (racine du dépôt, ignoré par Git, jamais publié), et `vendor/marked.min.js` est la dépendance locale du visualiseur. Il n’y a ni outil de compilation, ni gestionnaire de paquets, ni suite de tests.

## Développement local

Depuis la racine du dépôt, lancez `npm run dev`, puis ouvrez `http://localhost:5173/`. Le navigateur doit charger la page via HTTP, car le visualiseur récupère les fichiers Markdown et ne fonctionne pas depuis une URL `file://`. Il détecte les changements de fichiers toutes les deux secondes.

## Contenu et conventions

Rédigez le contenu du jeu en français, avec des phrases courtes et un langage simple. Dans les fichiers Markdown, conservez les titres et libellés attendus par le visualiseur. Les chapitres du jeu utilisent `## N. Titre`, les scénarios `## Scénario N : Nom`, et chaque quête un titre `### Nom (type)`. Les cartes suivent le format décrit dans `cartes.md` : un titre `### Nom`, puis des lignes `**Libellé :** texte`.

`game.md` est la référence des règles et des rôles. Après une modification des règles, mettez aussi à jour les fiches joueur et MJ, les scénarios concernés et les cartes. Gardez les secrets hors de la fiche joueur. Vérifiez que chaque scénario contient le bon nombre de rôles et que chaque rôle existe dans le catalogue. Si vous ajoutez un rôle ou une quête, mettez à jour les cartes d’icônes dans `index.html`.

Pour le HTML et le CSS, respectez le style existant dans `index.html` : indentation cohérente, sélecteurs et composants regroupés par section. Gardez `marked.min.js` en local afin que la page reste utilisable hors ligne.

## Vérification et contributions

Aucun test automatisé n’est configuré. Après vos changements, démarrez le serveur local et vérifiez l’onglet concerné, ainsi que la mise en page imprimée si le contenu ou les styles d’impression ont changé. Les PDF peuvent être réexportés depuis les boutons d’impression du site.

L’historique contient peu de commits, sans convention stable. Utilisez un sujet de commit court et explicite, par exemple `Corrige les effectifs du scénario 4`. Une demande de fusion doit résumer les changements, signaler les règles ou documents synchronisés et inclure des captures d’écran lorsque l’affichage ou l’impression change.
