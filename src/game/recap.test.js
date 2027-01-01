import { test, assert } from "vitest";
import { apply, newState } from "./engine.js";
import { KINDS } from "./rules.js";
import { recapFile } from "./recap.js";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const run = (s, cmd) => apply(s, cmd, env);

function game() {
  const roles = ["Voyante", "Salvateur", "Reclus", "Bouffon", "Loup simple", "Loup simple"];
  return newState({
    code: "ABCD", gm: {}, bells: [{ id: "b1", label: "Intervention 1", at: "20:30" }, { id: "b2", label: "Intervention 2", at: "20:45" }],
    players: roles.map((r, i) => ({ name: "J" + i, role: r })),
  }, env);
}
const byRole = (s, role) => s.players.find((p) => p.role === role);
// Le JSON du récap est dans le bloc clôturé après « Données de la partie ».
const data = (md) => JSON.parse(md.split("## Données de la partie")[1].replace(/^\s*`{3,}json\n/, "").replace(/\n`{3,}\s*$/, ""));

// Une partie où le moteur produit un événement de chaque type, sauf l'annulation (un événement annulé n'est pas dans le récap).
function fullGame() {
  let s = game();
  const [a, b] = s.players, voy = byRole(s, "Voyante"), sal = byRole(s, "Salvateur"), wolf = byRole(s, "Loup simple");
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  s = run(s, { type: "action", actor: wolf.id, power: "attaque", targets: [sal.id] });
  s = run(s, { type: "action", actor: sal.id, power: "salvateur", targets: [a.id] });
  s = run(s, { type: "action", actor: voy.id, power: "voyante", targets: [b.id] });
  s = run(s, { type: "record", kind: "avoided", target: a.id, detail: "Salvateur" });
  s = run(s, { type: "record", kind: "loss", target: b.id, detail: "Vote du village" });
  s = run(s, { type: "record", kind: "heal", target: b.id, detail: "Soin" });
  s = run(s, { type: "setRole", id: a.id, role: "Soldat" });
  s = run(s, { type: "setCamp", id: a.id, camp: "wolf" });
  s = run(s, { type: "rumor", text: "Quelqu'un ment" });
  s = run(s, { type: "confession", actor: a.id, clipId: "J0/c.webm", context: "libre" });
  s = run(s, { type: "answer", target: voy.id, text: "Enquête sur J1 : PAS LOUP" });
  s = run(s, { type: "awardVif", id: b.id });
  s = run(s, { type: "announce", text: "Bonsoir" });
  s = run(s, { type: "ring", bellId: "b2" });
  s = run(s, { type: "grant", actor: voy.id, power: "voyante" });
  s = run(s, { type: "annotate", ref: s.events.find((e) => e.kind === "confession").id, text: "Rigole" });
  // un événement annulé ne doit pas apparaître
  s = run(s, { type: "record", kind: "loss", target: a.id, cause: "hunter" });
  s = run(s, { type: "void", ref: s.events.at(-1).id });
  return s;
}

test("chaque type d'événement du moteur a une phrase dédiée dans la chronologie du récap", () => {
  const s = fullGame();
  const d = data(recapFile(s));
  const kinds = new Set(d.events.map((e) => e.kind));
  for (const k of Object.keys(KINDS).filter((k) => k !== "void" && k !== "confession")) assert.ok(kinds.has(k), `le scénario de test ne produit pas « ${k} »`);
  // « Cloche : … » est le détail de la cloche elle-même, pas un repli.
  const fallback = new RegExp(`^(${Object.values(KINDS).filter((l) => l !== KINDS.bell).map((l) => l.replace(/[()/]/g, "\\$&")).join("|")}) : `);
  for (const line of d.timeline) assert.ok(!fallback.test(line.text), `phrase de repli : ${line.text}`);
  assert.ok(!d.events.some((e) => e.kind === "void" || e.detail === "hunter"), "l'événement annulé ne doit pas être listé");
  assert.ok(!d.timeline.some((l) => /enregistre une confession/.test(l.text)), "les confessions restent hors de la chronologie");
});

test("le récap contient le résultat, les victoires solitaires et aucun PIN", () => {
  let s = fullGame();
  const bouffon = byRole(s, "Bouffon");
  s = run(s, { type: "setPin", id: bouffon.id, pin: "SELSECRET" });
  s = run(s, { type: "conclude", winner: "wolf", notes: "Fin tendue", solos: [bouffon.id] });
  const md = recapFile(s);
  const d = data(md);
  assert.strictEqual(d.result, "Victoire des loups");
  assert.deepEqual(d.soloWinners, [bouffon.name]);
  assert.strictEqual(d.finalNotes, "Fin tendue");
  assert.ok(!md.includes("SELSECRET") && !/"pin"/.test(md));
  assert.strictEqual(d.totals.players, 6);
  assert.strictEqual(d.totals.lostLives, 1);
  assert.strictEqual(d.totals.restoredLives, 1);
  assert.strictEqual(d.totals.rumors, 1);
  assert.strictEqual(d.totals.confessions, 1);
  assert.strictEqual(d.playerStories.find((p) => p.name === "J0").initialRole, "Voyante");
});

test("un export sans résultat renseigné reste possible, même sur une partie vide", () => {
  for (const s of [game(), fullGame()]) {
    const md = recapFile(s);
    const d = data(md);
    assert.strictEqual(d.result, undefined);
    assert.deepEqual(d.soloWinners, []);
    assert.match(md, /Si ce résultat manque, indique-le/);
  }
});

test("un bloc de code dans les données ne casse pas la clôture du récap", () => {
  let s = game();
  s = run(s, { type: "announce", text: "Voici ```du code``` et ````plus````" });
  assert.strictEqual(data(recapFile(s)).events[0].detail, "Voici ```du code``` et ````plus````");
});
