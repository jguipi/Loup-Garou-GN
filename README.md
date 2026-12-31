# Loup-Garou : La nuit des secrets

Un jeu de Loup-Garou pour animer une soirée du Nouvel An, prévu pour 6 à 20 joueurs. Ce dépôt contient les règles, les scénarios, les fiches imprimables et un site local qui regroupe les documents.

## Lancer le site en local

1. Ouvrez un terminal dans le dossier du projet (`D:\Programmations\Loup-Garou-GN`).
2. Démarrez le serveur HTTP intégré à Python :

   ```bash
   python -m http.server 8000
   ```

   Sur macOS ou Linux, vous pouvez utiliser `python3 -m http.server 8000`.
3. Dans votre navigateur, ouvrez [http://localhost:8000/index.html](http://localhost:8000/index.html).
4. Pour arrêter le serveur, revenez au terminal et appuyez sur `Ctrl+C`.

Ouvrez la page via le serveur, pas directement avec `file://` : le site charge les fichiers Markdown avec `fetch`. Il actualise son affichage automatiquement environ toutes les deux secondes lorsque les fichiers changent.

## Contenu du dépôt

- `index.html` : visualiseur web et fonctions d’impression.
- `game.md` : règles principales et catalogue des rôles.
- `scenarios.md` : scénarios jouables et réserve de quêtes.
- `fiche-joueur.md` : résumé destiné aux joueurs.
- `fiche-mj.md` : aide-mémoire du maître du jeu.
- `cartes.md` : contenu des cartes imprimables.
- `fiche-joueur.pdf`, `fiche-mj.pdf`, `cartes.pdf` et `guide-personnages.pdf` : exports PDF à imprimer.
- `vendor/marked.min.js` : bibliothèque Markdown incluse localement pour permettre une utilisation hors ligne.
- `assets/` : documents de référence qui ne sont pas chargés par le site.

## Modifier les documents

Le contenu du jeu est en français. `game.md` est la référence des règles et des rôles ; les fiches sont des résumés adaptés à leur public. Après toute modification des règles, vérifiez et mettez à jour les fiches, scénarios et cartes concernés. Les fichiers Markdown utilisent des titres et libellés structurés que le visualiseur interprète : conservez leur format existant.

Après une modification, vérifiez la page concernée dans le navigateur. Si vous modifiez les fiches, les cartes ou les styles d’impression, vérifiez aussi le rendu imprimable et réexportez les PDF concernés depuis le site. Aucun processus de compilation, gestionnaire de paquets ou test automatisé n’est configuré.

Pour les consignes détaillées aux contributeurs, consultez [AGENTS.md](AGENTS.md).
