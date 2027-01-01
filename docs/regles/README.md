# Loup-Garou : la nuit des secrets

Un jeu de Loup-Garou qui se déroule en arrière-plan d'une soirée. Le site rassemble les règles, les scénarios, les fiches à imprimer et les cartes. Le contenu est en français.

## Lancer le site

Depuis la racine du dépôt :

```sh
npm install
npm run dev
```

Ouvre ensuite [http://localhost:5173/](http://localhost:5173/).

N'ouvre pas `index.html` directement avec `file://`. Le site charge les fichiers Markdown avec `fetch` et a besoin d'un serveur HTTP.

Le projet ne nécessite ni installation de dépendances, ni étape de compilation. Le parseur Markdown est fourni dans `vendor/marked.min.js`.

## Utiliser le site

- Navigue avec les onglets : règles, scénarios et quêtes, fiches, personnages et cartes.
- Le sélecteur en haut à droite permet de choisir **Tous** ou un groupe de **6 à 20 joueurs**. Le site affiche aussi le nombre de loups correspondant. Les scénarios sont filtrés selon le nombre choisi. Si aucun scénario ne correspond exactement, les plus proches sont affichés.
- Le site relit les fichiers Markdown toutes les deux secondes. Après une modification, l'affichage se met à jour sans rechargement manuel.
- Les onglets **Fiche joueur**, **Fiche MJ**, **Personnages** et **Cartes** proposent une version imprimable. Les cartes sont au format compact de 47 x 65 mm, avec 16 cartes par page A4. Utilise le bouton **Imprimer**, puis choisis l'imprimante ou l'option d'enregistrement en PDF du navigateur.
- **Tout imprimer** génère un seul paquet : fiche joueur, guide des personnages et cartes compatibles avec le nombre sélectionné. Les scénarios, la fiche MJ et les règles complètes sont exclus. Imprime-les depuis leurs onglets si nécessaire.

### Tableau du MJ et salle de jeu

Ils font partie de l'app React à la racine du dépôt. Voir le `README.md` principal. L'onglet **Tableau MJ** du site ouvre l'app.

## Contenu du projet

| Fichier | Contenu |
| --- | --- |
| `game.md` | Règles principales et catalogue des rôles. |
| `scenarios.md` | Scénarios prêts à jouer et pool de quêtes. |
| `fiche-joueur.md` | Règles condensées pour les joueurs et résumé des rôles. |
| `fiche-mj.md` | Checklist, résolution des manches et aide-mémoire du maître du jeu. |
| `cartes.md` | Données des cartes imprimables et du guide des personnages. |
| `index.html` | Site statique qui transforme les fichiers Markdown en pages interactives et imprimables. |
| `vendor/marked.min.js` | Parseur Markdown local utilisé par le site. |
| `pdf/` | Exports imprimables. |
| `print/joueur-de-flute.html` | Modèle d'impression autonome des cartes du Joueur de flûte. |
| `reference/` (racine du dépôt, hors de `public/`) | Guides de tiers sous copyright, gardés en local et ignorés par Git. Jamais publiés. |

Les PDF du dossier `pdf/` (`fiche-joueur`, `fiche-mj`, `cartes`, `guide-personnages`, `kit-de-partie-6-joueurs`) sont des exports. Ils ne se mettent pas à jour avec les fichiers Markdown. Réexporte-les après toute modification destinée à l'impression.

## Modifier le contenu

- Écris le contenu en français, avec des phrases courtes.
- Mets à jour les fiches joueur et MJ lorsque les règles correspondantes changent.
- Pour adapter un passage à une plage de joueurs, encadre-le avec `<!--n:MIN-MAX-->` et `<!--/n-->`, par exemple `<!--n:1-6-->`.
- Pour qu'un scénario soit filtré par le site, indique son nombre de joueurs dans son titre, par exemple `## Scénario 1 : Exemple (12 joueurs)`. Utilise une plage pour un scénario valable pour plusieurs tailles de groupe, par exemple `(14 à 15 joueurs)`.
- Dans `cartes.md`, chaque carte commence par un titre `### Nom`. Les lignes `**Label :** texte` décrivent ses champs.

Avant d'ajouter ou de modifier un scénario, vérifie que le nombre de rôles correspond au nombre de joueurs et que chaque rôle existe dans le catalogue de `game.md`. Le nombre de loups est de 2 pour 6 à 10 joueurs, 3 pour 11 à 15 joueurs et 4 pour 16 à 20 joueurs. À 6 joueurs, n'utilise pas les Maçons, le Chien-loup ni l'Infect Père des Loups.

Le site repose sur la structure Markdown, pas seulement sur le texte. Conserve les titres et les formats existants pour que les sections, cartes et filtres continuent de fonctionner.
