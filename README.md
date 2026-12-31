# Loup-Garou : la nuit des secrets

Un jeu de Loup-Garou qui se déroule en arrière-plan d'une soirée. Le site rassemble les règles, les scénarios, les fiches à imprimer et les cartes. Le contenu est en français.

## Lancer le site

Depuis le dossier du projet, démarre un serveur local :

```sh
python3 -m http.server 8000
```

Ouvre ensuite [http://localhost:8000/index.html](http://localhost:8000/index.html).

N'ouvre pas `index.html` directement avec `file://`. Le site charge les fichiers Markdown avec `fetch` et a besoin d'un serveur HTTP.

Le projet ne nécessite ni installation de dépendances, ni étape de compilation. Le parseur Markdown est fourni dans `vendor/marked.min.js`.

## Utiliser le site

- Navigue avec les onglets : règles, scénarios et quêtes, fiches, personnages et cartes.
- Le sélecteur en haut à droite permet de choisir **Tous** ou un groupe de **6 à 20 joueurs**. Le site affiche aussi le nombre de loups correspondant. Les scénarios sont filtrés selon le nombre choisi. Si aucun scénario ne correspond exactement, les plus proches sont affichés.
- Le site relit les fichiers Markdown toutes les deux secondes. Après une modification, l'affichage se met à jour sans rechargement manuel.
- Les onglets **Fiche joueur**, **Fiche MJ**, **Personnages** et **Cartes** proposent une version imprimable. Les cartes sont au format compact de 47 x 65 mm, avec 16 cartes par page A4. Utilise le bouton **Imprimer**, puis choisis l'imprimante ou l'option d'enregistrement en PDF du navigateur.
- **Tout imprimer** génère un seul paquet : fiche joueur, guide des personnages et cartes compatibles avec le nombre sélectionné. Les scénarios, la fiche MJ et les règles complètes sont exclus. Imprime-les depuis leurs onglets si nécessaire.

### Tableau secret du MJ

Ouvre **Tableau MJ** depuis les onglets, ou [http://localhost:8000/mj-board.html](http://localhost:8000/mj-board.html). Utilise cette page seulement sur l'ordinateur du MJ. Le masque d'entrée et le bouton **Masquer le tableau** cachent l'écran, mais ne sont pas une authentification. Ne partage pas le navigateur avec les joueurs.

- Ajoute les joueurs et leurs rôles secrets. Chacun commence avec 2 vies. Note le camp réel, les amoureux, le modèle et les pouvoirs utilisés.
- Choisis la manche, puis enregistre qui vote pour qui, les attaques, les protections, les pertes de vie et les morts évitées avec leur raison. Pour les bulletins anonymes, laisse l'auteur inconnu. Le tableau ne peut pas retrouver un auteur absent du bulletin.
- Les votes sont comptés par manche. Une attaque ou un vote ne retire pas de vie automatiquement : résous les effets selon les règles, puis note le résultat. La limite d'une vie perdue par manche est vérifiée, avec l'exception du Chasseur.
- Le journal conserve l'ordre et l'heure des événements. Les changements de rôle et de camp y figurent aussi. Les notes des joueurs restent un aide-mémoire modifiable. **Annuler le dernier événement** corrige la dernière saisie et recalcule les vies et les votes.
- La sauvegarde est locale au navigateur et à l'adresse du site. Utilise un seul onglet de suivi. **Exporter l'histoire (JSON)** conserve une copie privée, avec les rôles secrets. Il n'y a pas d'import ni de synchronisation entre appareils. Exporte avant **Nouvelle partie**, avant d'effacer les données du navigateur ou de changer d'adresse.
- À la fin, indique le résultat annoncé et les derniers faits marquants dans **Fin de partie : le récap pour l'IA**. Clique sur **Créer le fichier récap pour l'IA (.md)**. Le fichier contient les rôles initiaux et finaux, les vies restantes, les votes par manche, le journal complet et une consigne pour un récit excitant avec jusqu'à 5 faits saillants, sans inventer de faits. Le résultat n'est jamais déduit automatiquement.
- Après la révélation des rôles, joins ce fichier à ton IA et demande-lui de suivre la consigne incluse. Relis le récit avant de le partager. Le site ne contacte aucune IA : tu décides où transmettre ce fichier privé. Les événements non saisis et les auteurs de bulletins anonymes restent inconnus.

Le tableau est exclu des impressions. Aucun changement aux règles du jeu.

## Contenu du projet

| Fichier | Contenu |
| --- | --- |
| `game.md` | Règles principales et catalogue des rôles. |
| `scenarios.md` | Scénarios prêts à jouer et pool de quêtes. |
| `fiche-joueur.md` | Règles condensées pour les joueurs et résumé des rôles. |
| `fiche-mj.md` | Checklist, résolution des manches et aide-mémoire du maître du jeu. |
| `cartes.md` | Données des cartes imprimables et du guide des personnages. |
| `index.html` | Site statique qui transforme les fichiers Markdown en pages interactives et imprimables. |
| `mj-board.html` | Tableau local et journal secret du maître du jeu. |
| `vendor/marked.min.js` | Parseur Markdown local utilisé par le site. |

Les fichiers `fiche-joueur.pdf`, `fiche-mj.pdf`, `cartes.pdf` et `guide-personnages.pdf` sont des exports. Ils ne se mettent pas à jour avec les fichiers Markdown. Réexporte-les après toute modification destinée à l'impression.

## Modifier le contenu

- Écris le contenu en français, avec des phrases courtes.
- Mets à jour les fiches joueur et MJ lorsque les règles correspondantes changent.
- Pour adapter un passage à une plage de joueurs, encadre-le avec `<!--n:MIN-MAX-->` et `<!--/n-->`, par exemple `<!--n:1-6-->`.
- Pour qu'un scénario soit filtré par le site, indique son nombre de joueurs dans son titre, par exemple `## Scénario 1 : Exemple (12 joueurs)`. Utilise une plage pour un scénario valable pour plusieurs tailles de groupe, par exemple `(14 à 15 joueurs)`.
- Dans `cartes.md`, chaque carte commence par un titre `### Nom`. Les lignes `**Label :** texte` décrivent ses champs.

Avant d'ajouter ou de modifier un scénario, vérifie que le nombre de rôles correspond au nombre de joueurs et que chaque rôle existe dans le catalogue de `game.md`. Le nombre de loups est de 2 pour 6 à 10 joueurs, 3 pour 11 à 15 joueurs et 4 pour 16 à 20 joueurs. À 6 joueurs, n'utilise pas les Maçons, le Chien-loup ni l'Infect Père des Loups.

Le site repose sur la structure Markdown, pas seulement sur le texte. Conserve les titres et les formats existants pour que les sections, cartes et filtres continuent de fonctionner.
