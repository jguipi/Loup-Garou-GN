# CLAUDE.md : contenu des règles (racine de `public/`)

Les fichiers décrits ici sont à la racine de `public/`. Le guide général du dépôt est le `CLAUDE.md` à la racine.

## What this is

Rules for a party "Loup-Garou" game played in the background of a New Year's party (6 to 20 players). No build, no tests, no package manager. Content is in French. Keep it in French.

## Run

```
npm run dev   # then open http://localhost:5173/
```

`index.html` fetches the `.md` files, so it does not work from `file://`. The page polls the files every 2 seconds and re-renders on change. No reload needed.

## Architecture

- `game.md`: core rules. Chapters are `## N. Titre`. Source of truth for the role catalog, wolf symbol, lives, quest rules, bonus and advantage lists.
- `scenarios.md`: 7 playable scenarios (`## Scénario N : Nom`), then the quest pool (`### N. Nom (type)`).
- `fiche-joueur.md`: condensed player handout (rules on the front, role list on the back). Not a copy of `game.md`: it is hand-shortened, so update it when rules change. Do not put secrets in it (it is shown to all players, so no fake-symbol rule, no scenario role list). The "Fiche joueur" tab prints as 2 A4 pages (print CSS at the end of the `<style>` in `index.html`); the section titled "Les rôles" gets a page break and the `###` headings group the role lines.
- `fiche-mj.md`: condensed game master sheet (checklist, what to say, the 5 interventions, resolution order, special answers, quests, events, end of game). Same rules as the player sheet: hand-shortened, update with `game.md`. It prints as 2 A4 pages. Section order matters for fitting 2 pages (multi-column print flow): small sections sit before the tall quest section. A trailing `---` at the end of a section forces a page break before the next one (handout tabs only).
- `cartes.md`: data for printable cards (47 x 65 mm, 16 per A4 page in a 4 x 4 grid). Print pages are packed across categories and after player-count filtering to avoid partially filled sheets. One `### Name` per card, then `**Label :** text` lines. Special labels: `Camp` (header text, also picks the color: village blue, loups red, mission gold, quête teal), `Copies` (print N times), `Icône` (emoji, roles get one from `ROLE_EMOJI`), `Pour : MJ` (card gets a "NE PAS DONNER" ribbon, used for the Ivrogne), `But` (overrides the auto goal line), `Guide` (replaces `Pouvoir` in the character guide). Sections: roles, missions, quests, bonus/advantages, tools. The role cards also feed the "Personnages" tab (printable character guide, grouped by the part after `·` in `Camp`). Card text must fit: after editing, check no `.pcard .body` overflows.
- `pdf/`: printed copies (`fiche-joueur`, `fiche-mj`, `cartes`, `guide-personnages`, `kit-de-partie-6-joueurs`). They go stale when the `.md` changes. Re-export from the site's print button.
- `index.html`: single-file viewer. Its "Tableau MJ" tab links to the app (`jeu/#/mj`), and the hero has a "Démarrer ou reprendre une partie" button to `jeu/`. It parses the markdown structure, not just the text. `vendor/marked.min.js` is the only dependency (kept local on purpose, the page must work offline at the party).
- `print/joueur-de-flute.html`: standalone print template for the Joueur de flûte cards (not linked from the site).
- The live game (`src/`) reads the role catalog from `game.md` section 3 (`parseRoles` in `src/game/rules.js`). Keep `**Nom.** description` paragraphs there. A new role also needs an entry in `ROLE_POWERS` (or the exemption list in `src/game/engine.test.js`).
- `reference/` (repo root, outside `public/`, git-ignored): third-party guides under copyright (Blood on the Clocktower role sheet, werewolf role guide PDF). Local only. Never put them in `public/`, it is published as is.

## Coupling to keep in sync

The viewer depends on these markdown patterns. Breaking them degrades the page to plain text:

- `## N. Titre` and `## Scénario N : Nom` open a section card. First `# ` line is the hero title. In `game.md`, an unnumbered `## ` right after it is the tagline.
- Roles in `game.md` section 3: one paragraph per role, `**Nom.** description`, under an `###` heading containing "information", "protection", "action", "confusion" or "loups" (sets the card color).
- Scenario fact lines: `**Loups (n) :**`, `**Village (n) :**`, `**Quêtes :**` (comma separated, become chips). Other `**Label :**` lines become rows. A label starting with `Twist` is highlighted.
- Quests: `###` headings under the `## Les quêtes` section, with the type in parentheses. A type containing "duel" gets the red badge. The `- **Durée :**` and `- **Sans MJ :**` lines are read by `parseQuests` (`src/game/rules.js`): the game without MJ shows them when it proposes the quest (2 choices, scenario quests first, then any other quest). A quest without a `Sans MJ` line is never proposed. The announcement is cut at 500 characters, keep the line short. Bonus and wolf advantage names must match `VIF_BONUSES` and `WOLF_ADVANTAGES` in `rules.js`: the app applies them.
- Role and quest emoji are keyword maps (`ROLE_EMOJI`, `QUEST_EMOJI`, `SEC_EMOJI`) in `index.html`. A new role or quest needs a keyword there or it gets a default icon.
- Inline `` `game.md` `` and `` `scenarios.md` `` become links between tabs.

## Game design rules to preserve

- No role without a power or a confusion effect. Never add a plain "villageois". "Village" only names the non-wolf team.
- Wolves do not know each other. They find each other with a shared symbol. Fake symbols go to confusion roles.
- Game format: 3 manches, 3 quests (but only ONE quest per game under 7 players, at intervention 3, to keep the party free and limit bonuses), 5 MJ interventions, no phase where everyone closes their eyes, no personal phones.
- Quests come in two kinds (plus the permanent Vif d'or, a whole-game hunt with a once-only bonus chosen by the holder, not counted in the manche quests). Cooperative: success gives the village a bonus, failure gives the wolves an advantage. Team duel: no village success or failure, the winning team secretly picks who gets a bonus. A duel must never reveal who is a wolf.
- Wolf count by group size: 6 to 10 = 2, 11 to 15 = 3, 16 to 20 = 4.
- 6-player scenarios (7 to 13 in `scenarios.md`) must not use Maçons, Chien-loup or Infect (parity comes too fast).
- Each scenario's role list must add up to its player count, and every role it names must exist in the `game.md` catalog. Recount after any edit.

## Style

Short sentences, plain language, no em dash (use commas, periods, colons). Applies to the markdown content too.
