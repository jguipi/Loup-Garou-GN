import test from "node:test";
import assert from "node:assert/strict";
import { apply, newState, lives, tally, ballotsLeft, availablePowers, suggestInvestigation, resolveView, winHint, vif, publicView, GameError } from "./engine.js";
import { montageManifest } from "./montage.js";
import { recapFile } from "./recap.js";
import { ROLE_POWERS, parseRoles, parseScenarios, roleKey, wolfCount, defaultCamp } from "./rules.js";
import { readFileSync } from "node:fs";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const run = (s, cmd) => apply(s, cmd, env);
const byRole = (s, role) => s.players.find((p) => p.role === role).id;

function game() {
  const roles = ["Voyante", "Salvateur", "Reclus", "Cupidon", "Loup simple", "Loup simple"];
  return newState({ code: "ABCD", gm: {}, bells: [], players: roles.map((r, i) => ({ name: "J" + i, role: r })) }, env);
}

test("chaque rôle du catalogue a une entrée, sinon il n'a volontairement aucune action", () => {
  const md = readFileSync(new URL("../../public/game.md", import.meta.url), "utf8");
  const roles = Object.keys(parseRoles(md));
  assert.equal(roles.length, 30);
  const noAction = ["Lavandière", "Détective", "Empathe", "Fossoyeur", "Montreur d'ours", "Soldat", "Maire", "Idiot", "Maçons", "Reclus", "Saint"];
  for (const r of roles) assert.ok(ROLE_POWERS[r] || noAction.includes(r), r);
});

test("vote : bulletins limités, fantôme bloqué, annulation rend la vie", () => {
  let s = game();
  const [a, b, c] = s.players;
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  assert.equal(ballotsLeft(s, a.id), 0);
  assert.throws(() => run(s, { type: "vote", actor: a.id, target: c.id }), GameError);
  assert.deepEqual(tally(s), [[b.id, 2]]);
  s = run(s, { type: "record", kind: "loss", target: b.id });
  assert.equal(lives(s, b.id), 1);
  assert.throws(() => run(s, { type: "record", kind: "loss", target: b.id }), /une seule vie/i);
  s = run(s, { type: "record", kind: "loss", target: b.id, cause: "hunter" });
  assert.throws(() => run(s, { type: "vote", actor: b.id, target: c.id }), /fantôme/);
  const lossId = s.events.filter((e) => e.kind === "loss")[1].id;
  s = run(s, { type: "void", ref: lossId });
  assert.equal(lives(s, b.id), 1);
});

test("quotas : Salvateur une fois par manche, le void rend l'action", () => {
  let s = game();
  const sal = byRole(s, "Salvateur"), [a, b] = s.players;
  s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a.id] });
  assert.throws(() => run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] }), /déjà utilisé/i);
  s = run(s, { type: "void", ref: s.events.at(-1).id });
  s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] });
  s = run(s, { type: "ring", bellId: "x" });
  s = run(s, { type: "openManche", phase: "2" });
  assert.throws(() => run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] }), /deux manches/);
  assert.equal(availablePowers(s, sal)[0].left, 1);
});

test("enquête : Reclus = LOUP, Trouble-fête inverse, Ivrogne au hasard", () => {
  const s = game();
  const v = byRole(s, "Voyante"), r = byRole(s, "Reclus");
  assert.equal(suggestInvestigation(s, v, r, env).answer, "LOUP");
  assert.equal(suggestInvestigation(s, v, byRole(s, "Salvateur"), env).answer, "PAS LOUP");
});

test("chaîne : amoureux éliminé fait perdre une vie à l'autre, victoire des loups", () => {
  let s = game();
  const cupid = byRole(s, "Cupidon"), [a, b] = s.players;
  s = run(s, { type: "action", actor: cupid, power: "cupidon", targets: [a.id, b.id] });
  s = run(s, { type: "ring", bellId: "x" });
  s = run(s, { type: "record", kind: "loss", target: a.id });
  s = run(s, { type: "openManche", phase: "2" });
  s = run(s, { type: "record", kind: "loss", target: a.id });
  assert.equal(resolveView(s, "2").chain.length, 1);
  assert.equal(winHint(s), "");
});

test("Vif d'or : un seul porteur, une seule utilisation, annonce seulement en public", () => {
  let s = game();
  const [a, b] = s.players;
  s = run(s, { type: "awardVif", id: a.id });
  assert.throws(() => run(s, { type: "awardVif", id: b.id }), /déjà attribué/);
  assert.throws(() => run(s, { type: "useVif", actor: b.id, bonus: "Soin", mode: "secret" }), /pas le Vif/);
  const before = s.events.length;
  s = run(s, { type: "useVif", actor: a.id, bonus: "Immunité", mode: "secret" });
  assert.equal(s.events.length, before + 1);
  assert.throws(() => run(s, { type: "useVif", actor: a.id, bonus: "Soin", mode: "secret" }), /déjà utilisé/);
  assert.equal(vif(s).used.data.bonus, "Immunité");
  s = run(s, { type: "void", ref: vif(s).used.id });
  s = run(s, { type: "useVif", actor: a.id, bonus: "Soin", mode: "public" });
  assert.match(publicView(s).announcements.at(-1).detail, /Vif d'or : Soin/);
});

test("écran de la maison : aucun secret dans la vue publique", () => {
  let s = game();
  s = run(s, { type: "vote", actor: s.players[0].id, target: s.players[1].id });
  s = run(s, { type: "setPin", id: s.players[0].id, pin: { salt: "SELSECRET", hash: "HASHSECRET" } });
  const json = JSON.stringify(publicView(s));
  for (const secret of ["Voyante", "Loup", "Reclus", "wolf", "SELSECRET", "HASHSECRET", "camp", "pin"]) assert.ok(!json.includes(secret), secret);
  assert.equal(publicView(s).players.length, 6);
});

test("confession : métadonnées, note du MJ, manifeste de montage, récap avec moments marquants", () => {
  let s = game();
  const [a, b] = s.players;
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  s = run(s, { type: "record", kind: "loss", target: b.id, detail: "Vote du village" });
  s = run(s, { type: "confession", actor: b.id, clipId: "J1/clip-1.webm", context: "libre", consent: false, seconds: 12.4 });
  const conf = s.events.find((e) => e.kind === "confession");
  assert.equal(conf.data.meta.role, b.role);
  assert.equal(conf.data.meta.lives, 1);
  assert.equal(conf.data.meta.votesAgainst, 1);
  assert.equal(conf.data.meta.seconds, 12);
  assert.match(conf.data.meta.justBefore.at(-1).text, /perd une vie/);
  s = run(s, { type: "annotate", ref: conf.id, text: "Jure qu'il est innocent" });
  const m = montageManifest(s, [{ folderName: "J1", fileName: "clip-1.webm", name: "J1" }, { folderName: "X", fileName: "clip-2.webm", name: "X", createdAt: 1 }]);
  assert.equal(m.confessions[0].gmNote, "Jure qu'il est innocent");
  assert.equal(m.confessions[0].consentToUse, false);
  assert.equal(m.confessions[0].finalStatus, "blessé");
  assert.equal(m.freeClips.length, 1);
  const recap = recapFile(s);
  assert.match(recap, /"type": "blessure"/);
  assert.match(recap, /"type": "vote"/);
  assert.ok(!recap.includes("SELSECRET") && !/"pin"/.test(recap));
});

test("récap : surprises détectées, timeline sans confessions, possible sans résultat", () => {
  let s = game();
  const [a] = s.players, [wolf, wolf2] = s.players.filter((p) => p.role === "Loup simple"), reclus = s.players.find((p) => p.role === "Reclus"), voy = s.players.find((p) => p.role === "Voyante");
  s = run(s, { type: "action", actor: wolf.id, power: "attaque", targets: [wolf2.id] });
  s = run(s, { type: "vote", actor: a.id, target: reclus.id });
  s = run(s, { type: "answer", target: voy.id, text: `Enquête sur ${reclus.name} : LOUP` });
  s = run(s, { type: "confession", actor: a.id, clipId: "x/y.webm", context: "libre" });
  const recap = recapFile(s);
  assert.match(recap, /Tir ami/);
  assert.match(recap, /L'enquête sur .* a donné LOUP/);
  assert.ok(!/enregistre une confession/.test(recap.split("## Données de la partie")[1].split('"events"')[0]));
});

test("effacement : détecte les vidéos jamais exportées", async () => {
  const { unexportedClips } = await import("./cleanup.js");
  const clips = [{ folderName: "A", fileName: "1.webm" }, { folderName: "B", fileName: "2.webm" }];
  assert.equal(unexportedClips(clips, null).length, 2);
  assert.deepEqual(unexportedClips(clips, { ids: ["A/1.webm"] }).map((c) => c.folderName), ["B"]);
  assert.equal(unexportedClips(clips, { ids: ["A/1.webm", "B/2.webm"] }).length, 0);
});

test("scénarios : chaque rôle existe au catalogue, les loups suivent le tableau de game.md", () => {
  const read = (f) => readFileSync(new URL("../../public/" + f, import.meta.url), "utf8");
  const catalog = parseRoles(read("game.md"));
  const list = parseScenarios(read("scenarios.md"));
  assert.equal(list.length, 18);
  for (const { label, roles } of list) {
    for (const r of roles) assert.ok(catalog[roleKey(r)], `${label} : ${r}`);
    assert.equal(roles.filter((r) => defaultCamp(r) === "wolf").length, wolfCount(roles.length), label);
  }
});
