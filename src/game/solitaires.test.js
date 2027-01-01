// Rôles solitaires, Loup dormant, partie sans loup, victoires qui s'ajoutent, charme.
import { test, assert } from "vitest";
import { apply, newState, soloHints, winHint, resolveView, availablePowers, lives, isActive, isWolf } from "./engine.js";
import { shownRole } from "./rules.js";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const run = (s, cmd) => apply(s, cmd, env);

// Partie de test : un nom J0, J1... par rôle. Les rôles se retrouvent avec who(s, "Rôle") ou dans l'ordre.
const game = (roles) => newState({ code: "ABCD", gm: {}, bells: [], players: roles.map((role, i) => ({ name: "J" + i, role })) }, env);
const who = (s, role) => s.players.find((p) => p.role === role);
const toManche = (s, phase) => run(run(s, { type: "ring" }), { type: "openManche", phase });
const lose = (s, target, cause = "normal", by) => run(s, { type: "record", kind: "loss", target, cause, by });
// Élimine un joueur intact : une perte dans la manche courante, la seconde dans une autre manche (1 perte max par manche).
const eliminate = (s, id, cause = "normal", by) => {
  const other = s.phase === "4" ? "3" : String(Number(s.phase) + 1);
  const second = lose({ ...lose(s, id, cause, by), phase: other }, id, cause, by);
  return { ...second, phase: s.phase };
};
const fillers = (k) => Array(k).fill("Soldat");

test("Tueur masqué : détecté à 3 vies perdues par ses attaques, pas avant", () => {
  let s = game(["Tueur masqué", ...fillers(4)]);
  const [tueur, a, b, c, d] = s.players;
  s = lose(s, a.id, "attack", tueur.id);
  s = lose(s, b.id, "attack", tueur.id);
  assert.deepEqual(soloHints(s), []);
  // une perte qui n'est pas de lui ne compte pas
  s = lose(s, c.id, "vote");
  assert.deepEqual(soloHints(s), []);
  s = toManche(s, "2");
  s = lose(s, d.id, "attack", tueur.id);
  assert.match(soloHints(s).join(), /J0 \(Tueur masqué\) a fait perdre 3 vies/);
});

test("Tueur masqué : une perte annulée ne compte plus", () => {
  let s = game(["Tueur masqué", ...fillers(3)]);
  const [tueur, a, b, c] = s.players;
  s = lose(s, a.id, "attack", tueur.id);
  s = lose(s, b.id, "attack", tueur.id);
  s = lose(s, c.id, "attack", tueur.id);
  assert.strictEqual(soloHints(s).length, 1);
  s = run(s, { type: "void", ref: s.events.at(-1).id });
  assert.deepEqual(soloHints(s), []);
});

test("Prophète : détecté après 2 prédictions justes, pas une prédiction fausse", () => {
  let s = game(["Prophète", ...fillers(4)]);
  const [proph, a, b, c] = s.players;
  const predict = (s, target) => run(s, { type: "action", actor: proph.id, power: "prophetie", targets: [target.id] });
  // manche 1 : juste
  s = predict(s, a);
  s = lose(s, a.id, "vote");
  assert.deepEqual(soloHints(s), []);
  // manche 2 : fausse (c perd la vie, il avait prédit b)
  s = toManche(s, "2");
  s = predict(s, b);
  s = lose(s, c.id, "vote");
  assert.deepEqual(soloHints(s), []);
  // manche 3 : juste
  s = toManche(s, "3");
  s = predict(s, b);
  s = lose(s, b.id, "vote");
  assert.match(soloHints(s).join(), /J0 \(Prophète\) a prédit 2 votes/);
});

test("Prophète : une perte qui ne vient pas du vote ne valide pas la prédiction", () => {
  let s = game(["Prophète", ...fillers(3)]);
  const [proph, a, b] = s.players;
  s = run(s, { type: "action", actor: proph.id, power: "prophetie", targets: [a.id] });
  s = lose(s, a.id, "attack", b.id);
  s = toManche(s, "2");
  s = run(s, { type: "action", actor: proph.id, power: "prophetie", targets: [b.id] });
  s = lose(s, b.id, "attack", a.id);
  assert.deepEqual(soloHints(s), []);
});

test("Embrasement : refusé avant la manche 2", () => {
  const s = game(["Pyromane", ...fillers(3)]);
  const [pyro, a, b] = s.players;
  const marked = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [a.id, b.id] });
  assert.throws(() => run(marked, { type: "action", actor: pyro.id, power: "embrasement" }), /manche 2/);
});

test("Embrasement : une perte proposée par joueur marqué, b marqué deux fois", () => {
  let s = game(["Pyromane", ...fillers(4)]);
  const [pyro, a, b, c] = s.players;
  s = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [a.id, b.id] });
  s = toManche(s, "2");
  s = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [b.id, c.id] });
  s = run(s, { type: "action", actor: pyro.id, power: "embrasement" });
  const chain = resolveView(s).chain.filter((x) => /Embrasement/.test(x.text));
  // a, b et c sont marqués (b deux fois, proposé une seule fois)
  assert.strictEqual(chain.length, 3);
  assert.deepEqual(chain.map((x) => x.cmd.target).sort(), [a.id, b.id, c.id].sort());
  // Embrasement : un joueur déjà blessé dans la manche perd quand même 1 vie
  s = lose(s, a.id, "vote");
  s = run(s, chain.find((x) => x.cmd.target === a.id).cmd);
  assert.strictEqual(lives(s, a.id), 0);
  // la perte appliquée n'est plus proposée
  assert.strictEqual(resolveView(s).chain.filter((x) => /Embrasement/.test(x.text)).length, 2);
});

test("Embrasement : un joueur marqué déjà éliminé n'est pas proposé", () => {
  let s = game(["Pyromane", ...fillers(3)]);
  const [pyro, a, b] = s.players;
  s = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [a.id, b.id] });
  s = lose(s, a.id);
  s = toManche(s, "2");
  s = lose(s, a.id);
  s = run(s, { type: "action", actor: pyro.id, power: "embrasement" });
  const chain = resolveView(s).chain.filter((x) => /Embrasement/.test(x.text));
  assert.deepEqual(chain.map((x) => x.cmd.target), [b.id]);
});

test("Embrasement : le Salvateur peut annuler la perte, la vie est rendue", () => {
  let s = game(["Pyromane", "Salvateur", ...fillers(3)]);
  const [pyro, sal, a, b] = s.players;
  s = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [a.id, b.id] });
  s = toManche(s, "2");
  s = run(s, { type: "action", actor: sal.id, power: "salvateur", targets: [a.id] });
  s = run(s, { type: "action", actor: pyro.id, power: "embrasement" });
  assert.strictEqual(resolveView(s).protections[0].target, a.id);
  const chain = resolveView(s).chain.filter((x) => /Embrasement/.test(x.text));
  for (const c of chain) s = run(s, c.cmd);
  assert.strictEqual(lives(s, a.id), 1);
  const lossOfA = s.events.find((e) => e.kind === "loss" && e.target === a.id);
  s = run(s, { type: "void", ref: lossOfA.id });
  assert.strictEqual(lives(s, a.id), 2);
  assert.strictEqual(lives(s, b.id), 1);
});

test("Pyromane : gagne avec 3 éliminés par l'Embrasement, pas avec 2", () => {
  let s = game(["Pyromane", ...fillers(4)]);
  const [pyro, a, b, c] = s.players;
  // chacun perd une vie hors Embrasement, puis la seconde par le feu, dans des manches différentes
  s = lose(s, a.id); s = lose(s, b.id); s = lose(s, c.id);
  s = toManche(s, "2");
  s = lose(s, a.id, "fire"); s = lose(s, b.id, "fire");
  assert.deepEqual(soloHints(s), []);
  s = lose(s, c.id, "fire");
  assert.match(soloHints(s).join(), /Embrasement a éliminé 3 joueurs : J0 \(Pyromane\) gagne/);
  assert.ok(isActive(s, pyro.id));
});

test("Bouffon : gagne s'il est éliminé par le vote, pas par une attaque", () => {
  const s = game(["Bouffon", "Loup simple", ...fillers(2)]);
  assert.deepEqual(soloHints(eliminate(s, s.players[0].id, "attack")), []);
  const t = eliminate(s, s.players[0].id, "vote");
  assert.match(soloHints(t).join(), /Bouffon\) a été éliminé\(e\) par le vote : il gagne/);
});

test("Loup dormant : se croit Voyante, compte comme loup dès le départ", () => {
  const s = game(["Loup dormant", "Loup simple", "Voyante", "Soldat", "Soldat", "Soldat"]);
  const dormant = who(s, "Loup dormant");
  assert.strictEqual(dormant.camp, "wolf");
  assert.ok(isWolf(s, dormant.id));
  assert.strictEqual(shownRole(dormant.role), "Voyante");
  assert.deepEqual(availablePowers(s, dormant.id).map((p) => p.key), ["voyante"]);
  // il compte dans les loups actifs : 2 loups sur 6 actifs, puis 3 non-loups éliminés
  // 2 loups (dont lui) face à 4 non-loups : rien. Deux non-loups éliminés : 2 contre 2, les loups gagnent.
  assert.strictEqual(winHint(s), "");
  let t = s;
  for (const p of s.players.filter((q) => !isWolf(s, q.id)).slice(0, 2)) t = eliminate(t, p.id);
  assert.match(winHint(t), /Autant de loups que de non-loups/);
});

test("Loup dormant : le réveil en Loup simple donne les cartes Attaque et garde le camp", () => {
  let s = game(["Loup dormant", "Loup simple", "Voyante", "Soldat", "Soldat", "Soldat"]);
  const dormant = who(s, "Loup dormant");
  s = run(s, { type: "setRole", id: dormant.id, role: "Loup simple" });
  const me = s.players.find((p) => p.id === dormant.id);
  assert.strictEqual(me.role, "Loup simple");
  assert.strictEqual(me.camp, "wolf");
  assert.strictEqual(shownRole(me.role), "Loup simple");
  const powers = availablePowers(s, me.id);
  assert.deepEqual(powers.map((p) => p.key), ["attaque"]);
  assert.strictEqual(powers[0].left, 3);
  // il peut jouer une carte Attaque
  const target = who(s, "Voyante");
  s = run(s, { type: "action", actor: me.id, power: "attaque", targets: [target.id] });
  assert.strictEqual(resolveView(s).attacks.length, 1);
  // annuler le réveil le remet Loup dormant
  s = run(s, { type: "void", ref: s.events.find((e) => e.kind === "role").id });
  assert.strictEqual(s.players.find((p) => p.id === me.id).role, "Loup dormant");
});

test("Loup dormant : l'enquête d'un Loup dormant est au hasard comme l'Ivrogne", async () => {
  const { suggestInvestigation } = await import("./engine.js");
  const s = game(["Loup dormant", "Loup simple", "Voyante", "Soldat", "Soldat", "Soldat"]);
  const asker = who(s, "Loup dormant"), target = who(s, "Loup simple");
  assert.strictEqual(suggestInvestigation(s, asker.id, target.id, { rng: () => 0.9 }).answer, "PAS LOUP");
  assert.strictEqual(suggestInvestigation(s, asker.id, target.id, { rng: () => 0.1 }).answer, "LOUP");
});

// ----- Partie sans loup (scénarios 19, 20, 21) -----

test("partie sans loup avec menaces : victoire du village quand toutes sont éliminées", () => {
  let s = game(["Tueur masqué", "Pyromane", ...fillers(3)]);
  const [tueur, pyro, a] = s.players;
  assert.strictEqual(winHint(s), "");
  // la seule élimination d'un innocent par le vote ne donne pas l'indice de défaite tant que les menaces vivent
  for (const p of [a]) { s = lose(s, p.id, "vote"); s = run({ ...s, phase: "2" }, { type: "record", kind: "loss", target: p.id, cause: "vote" }); }
  assert.strictEqual(winHint(s), "");
  // une menace éliminée ne suffit pas
  s = lose({ ...s, phase: "3" }, tueur.id);
  s = lose({ ...s, phase: "4" }, tueur.id);
  assert.strictEqual(winHint(s), "");
  s = lose({ ...s, phase: "1" }, pyro.id);
  s = lose({ ...s, phase: "2" }, pyro.id);
  assert.match(winHint(s), /Toutes les menaces solitaires sont éliminées : victoire du village/);
});

test("partie sans loup sans menaces (scénario 21) : indice de défaite au-delà de 2 innocents éliminés par le vote", () => {
  let s = game(["Bouffon", "Voyante", "Salvateur", "Soldat", "Soldat", "Soldat"]);
  const [bouffon, v, sal, a] = s.players;
  s = eliminate(s, v.id, "vote");
  s = eliminate(s, sal.id, "vote");
  assert.strictEqual(winHint(s), "");
  // le Bouffon éliminé par le vote ne compte pas comme innocent
  s = eliminate(s, bouffon.id, "vote");
  assert.strictEqual(winHint(s), "");
  // un 3e innocent
  s = eliminate(s, a.id, "vote");
  assert.match(winHint(s), /3 innocents éliminés par le vote : le village a perdu/);
});

test("partie sans loup : les éliminés autrement que par le vote ne sont pas des innocents tués", () => {
  let s = game(["Voyante", "Salvateur", "Soldat", "Soldat", "Soldat"]);
  for (const p of s.players.slice(0, 3)) s = eliminate(s, p.id, "attack");
  assert.strictEqual(winHint(s), "");
});

test("partie sans loup : pile 2 innocents éliminés, pas encore perdu", () => {
  let s = game(["Voyante", "Salvateur", "Soldat", "Soldat", "Soldat"]);
  for (const p of s.players.slice(0, 2)) s = eliminate(s, p.id, "vote");
  assert.strictEqual(winHint(s), "");
});

// ----- Victoires qui s'ajoutent -----

test("conclure avec des victoires solitaires les garde, et les noms se lisent", async () => {
  const { soloNames } = await import("./engine.js");
  let s = game(["Bouffon", "Pyromane", "Loup simple", "Voyante", "Soldat", "Soldat"]);
  const [bouffon, pyro] = s.players;
  s = run(s, { type: "conclude", winner: "wolf", notes: "Belle soirée", solos: [bouffon.id, pyro.id] });
  assert.deepEqual(s.conclusion, { winner: "wolf", notes: "Belle soirée", solos: [bouffon.id, pyro.id] });
  assert.deepEqual(soloNames(s), ["J0", "J1"]);
  // conclure une seconde fois sans `solos` garde les victoires déjà cochées
  s = run(s, { type: "conclude", winner: "village", notes: "Corrigé" });
  assert.deepEqual(s.conclusion.solos, [bouffon.id, pyro.id]);
  assert.strictEqual(s.conclusion.winner, "village");
  // on peut tout décocher
  s = run(s, { type: "conclude", winner: "village", notes: "", solos: [] });
  assert.deepEqual(s.conclusion.solos, []);
});

test("une vieille partie sans champ solos reste lisible", async () => {
  const { soloNames } = await import("./engine.js");
  let s = game(["Bouffon", "Loup simple", "Voyante", "Soldat"]);
  s = { ...s, conclusion: { winner: "village", notes: "vieille partie" } };
  assert.deepEqual(soloNames(s), []);
  s = run(s, { type: "conclude", winner: "wolf", notes: "fin" });
  assert.deepEqual(s.conclusion.solos, []);
  assert.strictEqual(s.conclusion.winner, "wolf");
  // une vieille partie sans conclusion.solos se lit aussi pour les indices
  assert.deepEqual(soloHints(s), []);
});

test("solos qui pointent un joueur inconnu : ignorés dans les noms", async () => {
  const { soloNames } = await import("./engine.js");
  let s = game(["Bouffon", "Voyante"]);
  s = run(s, { type: "conclude", winner: "village", notes: "", solos: [s.players[0].id, "fantome"] });
  assert.deepEqual(soloNames(s), ["J0"]);
});

// ----- Charme -----

test("charme : le Joueur de flûte gagne quand tous les autres actifs sont charmés", () => {
  let s = game(["Joueur de flûte", "Voyante", "Soldat", "Loup simple"]);
  const [flute, a, b, c] = s.players;
  s = run(s, { type: "action", actor: flute.id, power: "charme", targets: [a.id, b.id] });
  for (const id of [a.id, b.id]) s = run(s, { type: "setFlag", id, flag: "charmed", value: true });
  assert.strictEqual(winHint(s), "");
  s = toManche(s, "2");
  s = run(s, { type: "action", actor: flute.id, power: "charme", targets: [c.id] });
  s = run(s, { type: "setFlag", id: c.id, flag: "charmed", value: true });
  assert.match(winHint(s), /Joueur de flûte a charmé tous les autres/);
});

test("charme : un joueur charmé puis éliminé ne compte plus comme charmé", () => {
  let s = game(["Joueur de flûte", "Voyante", "Soldat", "Loup simple"]);
  const [flute, a, b, c] = s.players;
  for (const p of [a, b]) s = run(s, { type: "setFlag", id: p.id, flag: "charmed", value: true });
  // c n'est pas charmé : pas de victoire du flûtiste
  assert.strictEqual(winHint(s), "");
  // c éliminé : il ne bloque plus, tous les actifs restants sont charmés
  s = eliminate(s, c.id);
  assert.match(winHint(s), /Joueur de flûte a charmé tous les autres/);
  // b (charmé) éliminé : son charme ne compte plus, il ne reste que a
  s = eliminate(s, b.id);
  assert.match(winHint(s), /Joueur de flûte a charmé tous les autres/);
  // le Joueur de flûte éliminé : plus de victoire de sa part
  s = eliminate(s, flute.id);
  assert.ok(!/flûte/.test(winHint(s)));
});
