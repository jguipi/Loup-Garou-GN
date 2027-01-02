// Une partie simulée par scénario de scenarios.md, jouée du départ au conseil final avec les commandes du moteur.
import { test, assert } from "vitest";
import { readFileSync } from "node:fs";
import { newState, winHint, soloHints, resolveView, availablePowers, publicView, isActive, tally, lives, GameError } from "./engine.js";
import { parseRoles, parseScenarios, roleKey, wolfCount, defaultCamp, SOLO_ROLES, HOSTILE_ROLES } from "./rules.js";
import { env, run } from "../testing/engine.js";

const read = (f) => readFileSync(new URL("../../public/" + f, import.meta.url), "utf8");

const catalog = parseRoles(read("game.md"));
const scenarios = parseScenarios(read("scenarios.md"));
// Effectifs annoncés dans les titres : « (12 joueurs) » ou « (14 à 15 joueurs) » (deux parties).
const sizes = (md) => [...md.matchAll(/^## Scénario \d+ : .+? \((\d+)(?: à (\d+))? joueurs\)/gm)].flatMap((m) => (m[2] ? [+m[1], +m[2]] : [+m[1]]));

// Un scénario est valide si chaque rôle existe au catalogue et si les loups suivent le tableau de game.md.
function checkScenario({ label, roles }) {
  for (const r of roles) assert.ok(catalog[roleKey(r)], `${label} : rôle inconnu « ${r} »`);
  const wolves = roles.filter((r) => defaultCamp(r) === "wolf").length;
  assert.ok(wolves === wolfCount(roles.length) || (wolves === 0 && roles.some((r) => SOLO_ROLES.includes(r))), `${label} : ${wolves} loups, effectif faux`);
}

const BELLS = ["b1", "b2", "b3", "b4", "b5"].map((id, i) => ({ id, label: "Cloche " + (i + 1), at: new Date(Date.UTC(2026, 11, 31, 20 + i, 0)).toISOString() }));

// Joue une manche : pouvoirs, votes, cloche, résolution. Le joueur visé par la manche perd 1 vie.
function playManche(s, wolfPapers) {
  const ids = () => s.players.filter((p) => isActive(s, p.id)).map((p) => p.id);
  const victimId = ids()[0]; // le premier joueur actif : éliminé en 2 manches, puis le suivant
  // tout le monde vote pour la victime, qui vote pour un autre
  for (const id of ids()) s = run(s, { type: "vote", actor: id, target: id === victimId ? ids().find((o) => o !== id) : victimId });
  assert.strictEqual(tally(s)[0][0], victimId, "la victime du vote est en tête");
  if (wolfPapers) for (const p of s.players) if (p.camp === "wolf" && isActive(s, p.id)) s = run(s, { type: "wolfPaper", actor: p.id, found: [] });
  // chaque joueur actif joue chaque pouvoir disponible sur le premier autre joueur actif
  for (const id of ids()) {
    for (const power of availablePowers(s, id)) {
      if (power.reason || power.ghostOnly || power.key === "embrasement" || power.key === "salvateur") continue;
      const others = ids().filter((o) => o !== id);
      const [min] = Array.isArray(power.targets) ? power.targets : [power.targets];
      const targets = min === 0 ? [] : others.slice(0, min);
      s = run(s, { type: "action", actor: id, power: power.key, targets, choice: power.choices?.[0]?.[0], text: power.text ? "Une question ?" : undefined });
    }
  }
  s = run(s, { type: "rumor", text: "On dit que quelqu'un ment." });
  s = run(s, { type: "ring" });
  s = run(s, { type: "record", kind: "loss", target: victimId, cause: "vote" });
  // conséquences proposées par le moteur (amoureux, modèle, Embrasement), appliquées si elles sont permises.
  // Seul refus toléré : la victime a déjà perdu une vie dans cette manche. Tout autre refus fait échouer le test.
  for (const step of resolveView(s).chain) if (step.cmd) try { s = run(s, step.cmd); } catch (e) { if (!(e instanceof GameError) || !/^Une seule vie perdue par manche\./.test(e.message)) throw e; }
  return { s, victimId };
}

function playGame({ roles }) {
  const players = roles.map((role, i) => ({ name: "J" + i, role }));
  let s = newState({ code: "ABCD", gm: {}, bells: BELLS, players }, env);
  assert.strictEqual(s.players.length, roles.length);
  const victims = [];
  for (let i = 0; i < 4; i++) {
    if (i) s = run(run(s, { type: "ring" }), { type: "openManche", phase: String(i + 1) });
    const played = playManche(s, i === 0);
    s = played.s;
    victims.push(played.victimId);
    assert.ok(s.control.resolving && !s.control.voteOpen, "la cloche ferme le vote");
  }
  assert.strictEqual(s.phase, "4");
  s = run(s, { type: "conclude", winner: "Test", notes: "", solos: [] });
  return { s, victims };
}

test("le nombre de parties jouées suit scenarios.md", () => {
  assert.strictEqual(scenarios.length, sizes(read("scenarios.md")).length);
  assert.deepEqual(scenarios.map((s) => s.roles.length), sizes(read("scenarios.md")));
  assert.ok(scenarios.length >= 23);
});

for (const scenario of scenarios) {
  test(`partie simulée : ${scenario.label}`, () => {
    checkScenario(scenario);
    const { s, victims } = playGame(scenario);
    // la victime des manches 1 et 2 a perdu ses 2 vies par le vote
    assert.strictEqual(victims[0], victims[1]);
    assert.ok(!isActive(s, victims[0]));
    for (const p of s.players) assert.ok([0, 1, 2].includes(lives(s, p.id)), `vies de ${p.name}`);
    // indice de victoire cohérent avec l'état final
    const active = s.players.filter((p) => isActive(s, p.id));
    const wolves = active.filter((p) => p.camp === "wolf").length;
    const hadWolves = s.players.some((p) => p.camp === "wolf");
    const threats = s.players.filter((p) => HOSTILE_ROLES.includes(p.role));
    const expected = !hadWolves
      ? (threats.length && threats.every((p) => !isActive(s, p.id)) ? "Toutes les menaces solitaires sont éliminées : victoire du village." : "")
      : wolves === 0 ? "Plus aucun loup actif : victoire du village."
      : wolves >= active.length - wolves ? "Autant de loups que de non-loups actifs : victoire des loups."
      : wolves === 1 && active.find((p) => p.camp === "wolf").role === "Loup blanc" ? "Le Loup blanc est le dernier loup actif : il gagne seul."
      : "";
    assert.strictEqual(winHint(s), expected);
    assert.ok(Array.isArray(soloHints(s)));
    // l'écran de la maison ne reçoit aucun secret
    assert.notMatch(JSON.stringify(publicView(s)), /"(role|camp|pin)"/);
    assert.strictEqual(s.conclusion.winner, "Test");
  });
}

test("chaque quête d'un scénario a un déroulement sans MJ assez court pour une annonce", () => {
  for (const sc of scenarios) {
    assert.strictEqual(sc.questCards.length, sc.quests.length, `${sc.label} : quête sans ligne « Sans MJ »`);
    for (const q of sc.questCards) assert.ok(q.kind && q.duration && q.howNoGm.length < 300, `${sc.label} : ${q.name}`);
  }
});

test("un scénario avec un rôle inconnu ou un mauvais effectif fait échouer le test", () => {
  const ok = scenarios[0];
  assert.throws(() => checkScenario({ label: "X", roles: [...ok.roles.slice(1), "Rôle inventé"] }), /rôle inconnu/);
  assert.throws(() => checkScenario({ label: "X", roles: ok.roles.slice(1) }), /effectif faux/);
});
