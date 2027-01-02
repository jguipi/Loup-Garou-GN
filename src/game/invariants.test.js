// Test aléatoire : des suites de commandes valides et invalides, et des invariants qui doivent toujours tenir.
// Un échec affiche la graine. Pour le rejouer : SEED=12 npx vitest run src/game/invariants.test.js
import { test, assert } from "vitest";
import { apply, newState, lives, liveEvents, publicView, GameError } from "./engine.js";
import { ROLE_POWERS } from "./rules.js";

const SEEDS = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: 300 }, (_, i) => i + 1);
const STEPS = 80;
const ROLES = [...Object.keys(ROLE_POWERS), "Reclus", "Maire", "Bouffon", "Maçon"];
const LEAKS = ["SELSECRET", "HASHSECRET", "RUMEURSECRETE", "REPONSEMJ", "NOTEMJ", "NOTEJOUEUR", "wolf", "camp", "pin"];

// Petit générateur à graine (mulberry32) : même graine, même partie.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function play(seed) {
  const rng = seeded(seed);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const some = (list, max) => Array.from({ length: Math.floor(rng() * (max + 1)) }, () => pick(list));
  let n = 0;
  const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30) + n * 60000).toISOString(), id: () => `e${n++}`, rng };
  const bells = [1, 2, 3].map((i) => ({ id: `b${i}`, label: `Cloche ${i}`, at: new Date(Date.UTC(2026, 11, 31, 20, 30 + 15 * i)).toISOString() }));
  let s = newState({ code: "ABCD", gm: {}, bells, players: Array.from({ length: 8 }, (_, i) => ({ name: `J${i}`, role: pick(ROLES) })) }, env);

  const fail = (step, cmd, e) => {
    throw new Error(`graine ${seed}, étape ${step}, ${JSON.stringify(cmd)} : ${e.message}\nRejouer : SEED=${seed} npx vitest run src/game/invariants.test.js`, { cause: e });
  };
  const checkView = () => {
    const view = publicView(s), json = JSON.stringify(view);
    assert.deepEqual(Object.keys(view).sort(), ["announcements", "bell", "confessions", "control", "ending", "phase", "players", "timeline"]);
    for (const p of view.players) assert.deepEqual(Object.keys(p).sort(), ["id", "lives", "name"]);
    for (const leak of [...LEAKS, ...ROLES]) assert.ok(!json.includes(leak), `fuite : ${leak}`);
  };
  const checkLives = () => s.players.forEach((p) => assert.ok(lives(s, p.id) >= 0 && lives(s, p.id) <= 2, `${p.name} a ${lives(s, p.id)} vies`));

  const ids = () => [...s.players.map((p) => p.id), "personne"];
  const P = () => pick(ids());
  const command = () => {
    const ref = () => (rng() < 0.85 && s.events.length ? pick(s.events).id : "inconnu");
    const kinds = ["loss", "loss", "loss", "heal", "heal", "vote", "attack", "protection", "avoided", "power", "note", "zzz"];
    return pick([
      () => ({ type: "vote", actor: P(), target: P() }),
      () => ({ type: "action", actor: P(), power: pick([...new Set(Object.values(ROLE_POWERS).flat().map((x) => x.key)), "nope"]), targets: some(s.players.map((p) => p.id), 3), choice: pick(["village", "wolf", "x", undefined]), text: pick(["Question ?", ""]) }),
      () => ({ type: "wolfPaper", actor: P(), found: some(ids(), 4) }),
      () => ({ type: "rumor", text: pick(["RUMEURSECRETE", " "]) }),
      () => ({ type: "confession", actor: P(), clipId: "c", context: "libre", seconds: 3.4 }),
      () => ({ type: "annotate", ref: ref(), text: "NOTEMJ" }),
      () => ({ type: "awardVif", id: P() }),
      () => ({ type: "useVif", actor: P(), bonus: pick(["Immunité", "Soin", "Autre"]), mode: pick(["secret", "public", "x"]) }),
      () => ({ type: "setPin", id: P(), pin: { salt: "SELSECRET", hash: "HASHSECRET" } }),
      () => ({ type: "resetPin", id: P() }),
      ...Array(8).fill(() => ({ type: "record", kind: pick(kinds), actor: rng() < 0.5 ? P() : undefined, target: rng() < 0.9 ? P() : undefined, detail: pick(["", "raison"]), weight: pick([1, 1, 2, 0, 1.5]), cause: pick(["normal", "normal", "hunter", "fire", "vote"]) })),
      ...Array(4).fill(() => ({ type: "void", ref: ref() })),
      () => ({ type: "answer", target: P(), text: pick(["REPONSEMJ", ""]), re: ref() }),
      () => ({ type: "announce", text: pick(["Annonce", ""]) }),
      () => ({ type: "grant", actor: P(), power: pick(["salvateur", "voyante"]) }),
      () => ({ type: "setRole", id: P(), role: pick(ROLES) }),
      () => ({ type: "setCamp", id: P(), camp: pick(["wolf", "village"]) }),
      () => ({ type: "setFlag", id: P(), flag: pick(["noVote", "charmed", "notes", "mission", "fakeSymbol", "nope"]), value: pick([true, false, "NOTEJOUEUR"]) }),
      () => ({ type: "addPlayer", name: pick(["N1", "N2", "J1", " "]), role: pick([...ROLES, ""]) }),
      () => ({ type: "control", patch: { voteOpen: rng() < 0.5, actionsOpen: rng() < 0.5, brouillard: pick([0, 1]), pin: "SELSECRET" } }),
      () => ({ type: "ring", bellId: pick(["b1", "b2", "b3", "zzz"]) }),
      () => ({ type: "openManche", phase: pick(["1", "2", "3", "4", "9"]) }),
      () => ({ type: "pause" }),
      () => ({ type: "resume" }),
      () => ({ type: "shiftBells", minutes: pick([-5, 5, 10]) }),
      () => ({ type: "setConfig", patch: { ballots: pick([0, 1, 2, 3]), symbol: "S" } }),
      () => ({ type: "conclude", winner: "village", notes: "", solos: some(ids(), 2) }),
      () => ({ type: "inconnue" }),
    ])();
  };

  const start = s.players.map((p) => lives(s, p.id));
  for (let step = 1; step <= STEPS; step++) {
    const cmd = command();
    try {
      s = apply(s, cmd, env);
      checkLives();
      checkView();
    } catch (e) {
      if (!(e instanceof GameError) || !e.message) fail(step, cmd, e);
    }
  }

  // Tout annuler : les vies de départ reviennent. Certaines annulations sont refusées tant que d'autres restent, on réessaie.
  try {
    let progress = true;
    while (liveEvents(s).length && progress) {
      progress = false;
      for (const e of [...liveEvents(s)].reverse()) {
        try { s = apply(s, { type: "void", ref: e.id }, env); progress = true; checkLives(); } catch (err) { if (!(err instanceof GameError)) throw err; }
      }
    }
    assert.strictEqual(liveEvents(s).length, 0, "des événements ne peuvent pas être annulés");
    assert.deepEqual(s.players.map((p) => lives(s, p.id)).slice(0, start.length), start);
  } catch (e) { fail("annulation finale", {}, e); }
}

test("une partie au hasard garde des vies entre 0 et 2, aucun secret public, tout s'annule", () => {
  for (const seed of SEEDS) play(seed);
}, 60_000); // 300 parties : plus de 5 s sur le runner GitHub, plus lent qu'en local
