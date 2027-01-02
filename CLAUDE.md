# CLAUDE.md

Une app React + Vite, sans serveur, publiée sur GitHub Pages. Elle contient le jeu en direct (salle de jeu, tableau MJ), le confessionnal, et le site statique des règles.

Guides supplémentaires : `docs/regles/CLAUDE.md` (contenu des règles, couplage markdown, règles de conception du jeu) et `AGENTS.md`. Lis le premier avant de toucher les règles dans `public/`.

## Commandes

```
npm install
npm run dev       # Vite sur :5173. Les règles sont sur / et le jeu sur /jeu/
npm test          # vitest + couverture (tests à côté du code, src/**/*.test.js)
npm run build     # dist/ (base './', marche sous /Loup-Garou-GN/)
npm run verify    # test + build + e2e, à lancer avant de dire « fini »
npm run demo      # à regarder : une partie avec MJ, une sans MJ, jouées par des robots dans 3 fenêtres. Espace = pause. Hors verify (e2e/demo/)
```

Première fois : `npx playwright install chromium`. Un test seul : `npx vitest run <fichier>` ou `-t "nom"` (sans couverture ni seuils), `npx playwright test -g "nom"`, `npm run demo -- -g "sans MJ"`. Démo : `DEMO_SCENARIO=<n>` (numéro de `scenarios.md`), `DEMO_HEADLESS=1` (sans fenêtre, pour vérifier), `DEMO_LOG=1` (trace des gestes). Piège : un `vite preview` déjà lancé sur 4173 est réutilisé sans reconstruire, donc l'e2e et la démo testent un vieux `dist/`. Tout est détaillé dans le README, section « Tester ».

Pas de lint. La CI (`.github/workflows/ci.yml`) lance les tests, le build et l'e2e, et poste un rapport de tests et de couverture en commentaire de PR (`scripts/ci-report.mjs`). Un push sur `main` déploie via `.github/workflows/pages.yml`.

## Architecture

- `src/main.jsx` (page `jeu/index.html`): routage par hash (`#/`, `#/nouvelle`, `#/salle`, `#/mj`, `#/confessionnal`). GitHub Pages n'a pas de repli SPA, donc pas de routes par chemin.
- `src/session.jsx`: charge la partie sauvegardée, crée le store hôte, lance l'écoute du MJ à distance, lit le catalogue des rôles dans `game.md` (racine de `public/`, lu avec `../game.md` depuis `/jeu/`).
- `src/game/engine.js`: moteur pur. L'état est un journal d'événements (`events`), vies, votes et quotas se recalculent. Toute modification passe par `apply(state, commande)`. Une règle refusée lève `GameError` (message en français montré tel quel). Annuler = événement `void`, jamais de suppression.
- `src/game/auto.js`: partie sans MJ (bêta, `config.auto`). `autoResolve(state)` sonne la cloche et fait ce que le MJ clique dans `Resolve.jsx`, avec des choix par défaut. `session.jsx` le déclenche chaque seconde (`autoDue`) sur l'hôte, même hors de la salle. `gm` vaut `null` : pas de tableau du MJ. Une règle de résolution changée dans `Resolve.jsx` doit l'être aussi ici. `NEEDS_GM` liste les rôles sans effet sans MJ.
- `src/game/rules.js`: données que le code doit connaître (`ROLE_POWERS`, manches, horaires). `game.md` est du texte : un rôle ou un pouvoir nouveau doit aussi être ajouté dans `ROLE_POWERS`. Le test `engine.test.js` échoue si un rôle du catalogue n'a ni entrée ni exemption.
- `src/game/store.js`: store observable. `createHostStore` (ordinateur partagé, écrit dans IndexedDB à chaque commande) et `createRemoteStore` (appareil du MJ, envoie les commandes). Les vues utilisent `useGame(store)` sans voir la différence.
- `src/game/sync.js`: PeerJS. Trois sortes de clients : l'hôte, le MJ (`auth` + commandes) et l'écran de la maison (`metadata.role === "screen"`, reçoit seulement `publicView`, n'envoie rien). L'hôte (id `lgn-<code>`) est la source de vérité. Le MJ envoie `auth` puis des commandes. L'hôte refuse les commandes de joueur venant du MJ. Les joueurs n'utilisent jamais le réseau.
- `src/game/leaderboard.js`: classement à long terme (`#/classement`, ouvert à tous). Une ligne par partie terminée dans `kv` (`leaderboard`), totaux recalculés (`standings`), donc terminer deux fois ou rouvrir ne double rien. `session.jsx` appelle `syncGame` à chaque changement de l'hôte une fois la partie terminée. Chaque ligne garde aussi le scénario (`config.scenario`) et, par joueur, ce qu'il a fait (pouvoirs, tirs du Chasseur, votes du village, blocages subis, survie) : `insights` et `standings` en font les tableaux de bord de `Dashboards.jsx`. Les vieilles lignes sans ces champs comptent quand même. Les joueurs récurrents se reconnaissent au nom. Publier : le bouton « Publier dans le classement » (Fin de partie) ouvre une issue GitHub préremplie (`publishUrl`), le workflow `classement.yml` la fusionne dans `public/classement.json` et ouvre une PR (auteur collaborateur seulement, aucun jeton dans l'app). `public/classement.json` contient les parties publiées (les 2 premières, jouées à la main, n'ont que rôles et résultat). « Effacer toute la partie » garde le classement.
- `src/game/db.js`: IndexedDB (`kv` pour l'état, `clips` pour les vidéos). `crypto.js`: PBKDF2 pour le mot de passe MJ et les PIN.
- Les confessions portent leur contexte : la commande `confession` fige rôle, camp, vies, votes et derniers événements dans `event.data.meta`. `montage.js` fabrique le manifeste du ZIP, `recap.js` les `highlights` et portraits pour l'IA, `narrate.js` les phrases. Si tu ajoutes un type d'événement, ajoute sa phrase dans `narrate.js`.
- `publicView(state)` (dans `engine.js`) est la seule chose que l'écran de la maison reçoit. Tout champ ajouté doit être public par nature. Le test « aucun secret » doit rester vert.
- `src/testing/`: aides de test partagées (`engine.js` env, run, mkGame, toManche; `fakeDb.js`; `fakePeer.js`; `views.jsx`; `gm.jsx`). Réutilise, ne copie pas. Normes de test : `CODING_STANDARDS.md`.
- `src/views/`: `Screen` (écran de la maison), `Room` (salle de jeu, PIN), `Player` (écran du joueur), `Gm` + `Resolve` (tableau MJ), `Setup`, `Home`.
- `src/confessional/`: `Recorder.jsx` (caméra, bandeau du nom, relecture) est partagé entre la page libre `Confessional.jsx` et l'onglet Confession du jeu. `lib/recordingsApi.js` garde les noms de fonction de l'ancienne API mais écrit dans IndexedDB. `lib/zip.js` fabrique le paquet ZIP (sans compression).
- `public/`: site statique des règles (markdown + `index.html`), **page d'accueil du site**. Copié tel quel. L'app est une 2e page Vite : `jeu/index.html` (entrée Vite dans `vite.config.js`). En dev, un petit plugin sert `public/index.html` sur `/`. `public/sw.js`: réseau d'abord, cache en secours.

## Règles du dépôt

- Contenu et interface en français. Phrases courtes, pas de tiret cadratin (virgules, points, deux-points). Vaut aussi pour la doc et les règles.
- Utilise les termes de `GLOSSARY.md`.
- L'app n'envoie jamais de vidéo ni de jeton nulle part : l'export est un ZIP téléchargé par le MJ.
- Ne jamais committer `confessionnal/recordings/` (vieilles vidéos d'invités, ignoré) ni un export de partie réel (rôles secrets).
- Les rumeurs sont anonymes : ne stocke jamais l'auteur.
- Les PDF de `public/pdf/` sont des exports périmés. Réexporte-les depuis le site, pas à la main.
- Les états sauvegardés ont `version: 2`. Si tu changes la forme de l'état, ajoute une migration dans `loadSavedGame` et `readBackup`, sinon les sauvegardes d'une soirée en cours cassent.
