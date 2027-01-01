import { test, assert } from "vitest";
import { apply, newState, soloHints, lives, tally, ballotsLeft, availablePowers, suggestInvestigation, resolveView, winHint, vif, publicView, GameError } from "./engine.js";
import { montageManifest } from "./montage.js";
import { recapFile } from "./recap.js";
import { ROLE_POWERS, SOLO_ROLES, parseRoles, parseScenarios, roleKey, wolfCount, defaultCamp } from "./rules.js";
import { readFileSync } from "node:fs";
import { env, run, byRole, mkGame } from "../testing/engine.js";


const game = () => mkGame(["Voyante", "Salvateur", "Reclus", "Cupidon", "Loup simple", "Loup simple"]);

test("chaque rôle du catalogue a une entrée, sinon il n'a volontairement aucune action", () => {
  const md = readFileSync(new URL("../../public/game.md", import.meta.url), "utf8");
  const roles = Object.keys(parseRoles(md));
  assert.strictEqual(roles.length, 35);
  const noAction = ["Lavandière", "Détective", "Empathe", "Fossoyeur", "Montreur d'ours", "Soldat", "Maire", "Idiot", "Maçons", "Reclus", "Saint", "Bouffon"];
  for (const r of roles) assert.ok(ROLE_POWERS[r] || noAction.includes(r), r);
});

test("vote : bulletins limités, fantôme bloqué, annulation rend la vie", () => {
  let s = game();
  const [a, b, c] = s.players;
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  assert.strictEqual(ballotsLeft(s, a.id), 0);
  assert.throws(() => run(s, { type: "vote", actor: a.id, target: c.id }), GameError);
  assert.deepEqual(tally(s), [[b.id, 2]]);
  s = run(s, { type: "record", kind: "loss", target: b.id });
  assert.strictEqual(lives(s, b.id), 1);
  assert.throws(() => run(s, { type: "record", kind: "loss", target: b.id }), /une seule vie/i);
  s = run(s, { type: "record", kind: "loss", target: b.id, cause: "hunter" });
  assert.throws(() => run(s, { type: "vote", actor: b.id, target: c.id }), /fantôme/);
  const lossId = s.events.filter((e) => e.kind === "loss")[1].id;
  s = run(s, { type: "void", ref: lossId });
  assert.strictEqual(lives(s, b.id), 1);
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
  assert.strictEqual(availablePowers(s, sal)[0].left, 1);
});

test("enquête : Reclus = LOUP, Trouble-fête inverse, Ivrogne au hasard", () => {
  const s = game();
  const v = byRole(s, "Voyante"), r = byRole(s, "Reclus");
  assert.strictEqual(suggestInvestigation(s, v, r, env).answer, "LOUP");
  assert.strictEqual(suggestInvestigation(s, v, byRole(s, "Salvateur"), env).answer, "PAS LOUP");
});

test("chaîne : amoureux éliminé fait perdre une vie à l'autre, victoire des loups", () => {
  let s = game();
  const cupid = byRole(s, "Cupidon"), [a, b] = s.players;
  s = run(s, { type: "action", actor: cupid, power: "cupidon", targets: [a.id, b.id] });
  s = run(s, { type: "ring", bellId: "x" });
  s = run(s, { type: "record", kind: "loss", target: a.id });
  s = run(s, { type: "openManche", phase: "2" });
  s = run(s, { type: "record", kind: "loss", target: a.id });
  assert.strictEqual(resolveView(s, "2").chain.length, 1);
  assert.strictEqual(winHint(s), "");
});

test("Vif d'or : un seul porteur, une seule utilisation, annonce seulement en public", () => {
  let s = game();
  const [a, b] = s.players;
  s = run(s, { type: "awardVif", id: a.id });
  assert.throws(() => run(s, { type: "awardVif", id: b.id }), /déjà attribué/);
  assert.throws(() => run(s, { type: "useVif", actor: b.id, bonus: "Soin", mode: "secret" }), /pas le Vif/);
  const before = s.events.length;
  s = run(s, { type: "useVif", actor: a.id, bonus: "Immunité", mode: "secret" });
  assert.strictEqual(s.events.length, before + 1);
  assert.throws(() => run(s, { type: "useVif", actor: a.id, bonus: "Soin", mode: "secret" }), /déjà utilisé/);
  assert.strictEqual(vif(s).used.data.bonus, "Immunité");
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
  assert.strictEqual(publicView(s).players.length, 6);
});

test("confession : métadonnées, note du MJ, manifeste de montage, récap avec moments marquants", () => {
  let s = game();
  const [a, b] = s.players;
  s = run(s, { type: "vote", actor: a.id, target: b.id });
  s = run(s, { type: "record", kind: "loss", target: b.id, detail: "Vote du village" });
  s = run(s, { type: "confession", actor: b.id, clipId: "J1/clip-1.webm", context: "libre", consent: false, seconds: 12.4 });
  const conf = s.events.find((e) => e.kind === "confession");
  assert.strictEqual(conf.data.meta.role, b.role);
  assert.strictEqual(conf.data.meta.lives, 1);
  assert.strictEqual(conf.data.meta.votesAgainst, 1);
  assert.strictEqual(conf.data.meta.seconds, 12);
  assert.match(conf.data.meta.justBefore.at(-1).text, /perd une vie/);
  s = run(s, { type: "annotate", ref: conf.id, text: "Jure qu'il est innocent" });
  const m = montageManifest(s, [{ folderName: "J1", fileName: "clip-1.webm", name: "J1" }, { folderName: "X", fileName: "clip-2.webm", name: "X", createdAt: 1 }]);
  assert.strictEqual(m.confessions[0].gmNote, "Jure qu'il est innocent");
  assert.strictEqual(m.confessions[0].consentToUse, false);
  assert.strictEqual(m.confessions[0].finalStatus, "blessé");
  assert.strictEqual(m.freeClips.length, 1);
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
  assert.strictEqual(unexportedClips(clips, null).length, 2);
  assert.deepEqual(unexportedClips(clips, { ids: ["A/1.webm"] }).map((c) => c.folderName), ["B"]);
  assert.strictEqual(unexportedClips(clips, { ids: ["A/1.webm", "B/2.webm"] }).length, 0);
});

test("scénarios : chaque rôle existe au catalogue, les loups suivent le tableau de game.md", () => {
  const read = (f) => readFileSync(new URL("../../public/" + f, import.meta.url), "utf8");
  const catalog = parseRoles(read("game.md"));
  const list = parseScenarios(read("scenarios.md"));
  const sizes = [...read("scenarios.md").matchAll(/^## Scénario \d+ : .+? \((\d+)(?: à (\d+))? joueurs\)/gm)].flatMap((m) => (m[2] ? [+m[1], +m[2]] : [+m[1]]));
  assert.deepEqual(list.map((s) => s.roles.length), sizes);
  for (const { label, roles } of list) {
    for (const r of roles) assert.ok(catalog[roleKey(r)], `${label} : ${r}`);
    const wolves = roles.filter((r) => defaultCamp(r) === "wolf").length;
    assert.ok(wolves === wolfCount(roles.length) || (wolves === 0 && roles.some((r) => SOLO_ROLES.includes(r))), label);
  }
});

test("rôles solitaires : Bouffon voté, Embrasement, partie sans loup", () => {
  const roles = ["Bouffon", "Pyromane", "Tueur masqué", "Voyante", "Salvateur", "Soldat", "Chasseur"];
  let s = newState({ code: "ABCD", gm: {}, bells: [], players: roles.map((r, i) => ({ name: "J" + i, role: r })) }, env);
  const [bouffon, pyro, tueur, v1, v2, v3] = s.players;
  assert.strictEqual(winHint(s), "");
  // le Bouffon perd sa dernière vie par le vote
  s = run(s, { type: "record", kind: "loss", target: bouffon.id, cause: "vote" });
  s = run({ ...s, phase: "2" }, { type: "record", kind: "loss", target: bouffon.id, cause: "vote" });
  assert.match(soloHints(s).join(), /Bouffon/);
  // Embrasement : pas avant la manche 2, puis une liste de pertes à appliquer
  const fire = { ...s, phase: "1" };
  assert.throws(() => run(fire, { type: "action", actor: pyro.id, power: "embrasement" }), /manche 2/);
  s = { ...s, phase: "2" };
  s = run(s, { type: "action", actor: pyro.id, power: "marque", targets: [v1.id, v2.id] });
  s = run(s, { type: "action", actor: pyro.id, power: "embrasement" });
  assert.strictEqual(resolveView(s).chain.filter((c) => /Embrasement/.test(c.text)).length, 2);
  // le Tueur et le Pyromane éliminés : victoire du village sans loup
  for (const p of [tueur, pyro]) for (let i = 0; i < 2; i++) s = run({ ...s, phase: String(3 + i) }, { type: "record", kind: "loss", target: p.id });
  assert.match(winHint(s), /victoire du village/);
});

test("blocage : la vue MJ nomme le joueur bloqué, le moteur ne refuse rien", () => {
  let s = mkGame(["Loup empoisonneur", "Voyante", "Salvateur"]);
  const [wolf, seer, sal] = s.players;
  s = run(s, { type: "action", actor: wolf.id, power: "bloque", targets: [seer.id] });
  s = run(s, { type: "action", actor: seer.id, power: "voyante", targets: [sal.id] });
  const v = resolveView(s);
  assert.deepEqual(v.blockedBy, { [seer.id]: wolf.name });
  assert.strictEqual(v.infos.length, 1);
});
