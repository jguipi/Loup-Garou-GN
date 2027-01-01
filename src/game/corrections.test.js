// Corrections du MJ : chaque Correction est jouée, puis l'état est relu (vies, bulletins, charges, rôle, camp, cloches, PIN).
import { describe, test, assert } from "vitest";
import { apply, newState, lives, ballotsLeft, availablePowers, nextBell, GameError } from "./engine.js";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const run = (s, cmd, e = env) => apply(s, cmd, e);
const byRole = (s, role) => s.players.find((p) => p.role === role).id;
const last = (s, kind) => s.events.filter((e) => e.kind === kind).at(-1);
const undo = (s, ev) => run(s, { type: "void", ref: ev.id });
const left = (s, id, key) => availablePowers(s, id).find((p) => p.key === key).left;
const tenBells = (at) => at.map((t, i) => ({ id: "b" + i, label: "Cloche " + i, at: t }));

function game(bells = []) {
  const roles = ["Voyante", "Salvateur", "Reclus", "Cupidon", "Loup simple", "Loup simple"];
  return newState({ code: "ABCD", gm: {}, bells, players: roles.map((r, i) => ({ name: "J" + i, role: r })) }, env);
}

describe("annuler rend l'état d'avant", () => {
  test("un vote annulé rend le bulletin", () => {
    let s = game();
    const [a, b] = s.players;
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    assert.strictEqual(ballotsLeft(s, a.id), 0);
    s = undo(s, last(s, "vote"));
    assert.strictEqual(ballotsLeft(s, a.id), 1);
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    assert.strictEqual(ballotsLeft(s, a.id), 0);
  });

  test("une perte de vie annulée rend la vie, un soin annulé la reprend", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    assert.strictEqual(lives(s, b), 1);
    s = undo(s, last(s, "loss"));
    assert.strictEqual(lives(s, b), 2);
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "heal", target: b });
    assert.strictEqual(lives(s, b), 2);
    s = undo(s, last(s, "heal"));
    assert.strictEqual(lives(s, b), 1);
  });

  test("une élimination annulée ramène le joueur parmi les actifs", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "loss", target: b, cause: "hunter" });
    assert.strictEqual(lives(s, b), 0);
    s = undo(s, last(s, "loss"));
    assert.strictEqual(lives(s, b), 1);
    s = run(s, { type: "vote", actor: b, target: s.players[0].id });
  });

  test("un changement de rôle annulé rend l'ancien rôle", () => {
    let s = game();
    const id = byRole(s, "Voyante");
    s = run(s, { type: "setRole", id, role: "Salvateur" });
    assert.strictEqual(s.players.find((p) => p.id === id).role, "Salvateur");
    s = undo(s, last(s, "role"));
    assert.strictEqual(s.players.find((p) => p.id === id).role, "Voyante");
  });

  test("un changement de rôle annulé après un deuxième changement ne touche pas le rôle actuel", () => {
    let s = game();
    const id = byRole(s, "Voyante");
    s = run(s, { type: "setRole", id, role: "Salvateur" });
    const first = last(s, "role");
    s = run(s, { type: "setRole", id, role: "Cupidon" });
    s = undo(s, first);
    assert.strictEqual(s.players.find((p) => p.id === id).role, "Cupidon");
  });

  test("un changement de camp annulé rend l'ancien camp", () => {
    let s = game();
    const id = byRole(s, "Voyante");
    assert.strictEqual(s.players.find((p) => p.id === id).camp, "village");
    s = run(s, { type: "setCamp", id, camp: "wolf" });
    assert.strictEqual(s.players.find((p) => p.id === id).camp, "wolf");
    s = undo(s, last(s, "camp"));
    assert.strictEqual(s.players.find((p) => p.id === id).camp, "village");
  });

  test("le choix de camp du Chien-loup, annulé, rend aussi l'ancien camp", () => {
    let s = newState({ code: "ABCD", gm: {}, bells: [], players: [{ name: "A", role: "Chien-loup" }, { name: "B", role: "Voyante" }] }, env);
    const id = s.players[0].id, before = s.players[0].camp;
    s = run(s, { type: "action", actor: id, power: "camp", choice: before === "wolf" ? "village" : "wolf" });
    assert.notStrictEqual(s.players[0].camp, before);
    s = undo(s, s.events.at(-1));
    assert.strictEqual(s.players[0].camp, before);
    assert.strictEqual(left(s, id, "camp"), 1);
  });

  test("un pouvoir annulé rend sa charge", () => {
    let s = game();
    const sal = byRole(s, "Salvateur"), [a] = s.players;
    assert.strictEqual(left(s, sal, "salvateur"), 1);
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a.id] });
    assert.strictEqual(left(s, sal, "salvateur"), 0);
    s = undo(s, last(s, "protection"));
    assert.strictEqual(left(s, sal, "salvateur"), 1);
    // pouvoir à charges pour la partie : les attaques du Loup simple
    const wolf = byRole(s, "Loup simple");
    s = run(s, { type: "action", actor: wolf, power: "attaque", targets: [a.id] });
    assert.strictEqual(left(s, wolf, "attaque"), 2);
    s = undo(s, last(s, "attack"));
    assert.strictEqual(left(s, wolf, "attaque"), 3);
  });

  test("annuler deux fois le même événement est refusé", () => {
    let s = game();
    const [a, b] = s.players;
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    const vote = last(s, "vote");
    s = undo(s, vote);
    assert.throws(() => undo(s, vote), GameError);
    assert.throws(() => undo(s, vote), /déjà annulé/);
  });

  test("annuler un événement inconnu est refusé", () => {
    assert.throws(() => run(game(), { type: "void", ref: "nope" }), /introuvable/);
  });

  test("annuler l'annulation est refusé, l'événement reste annulé", () => {
    let s = game();
    const [a, b] = s.players;
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    s = undo(s, last(s, "vote"));
    assert.throws(() => undo(s, last(s, "void")), GameError);
    assert.strictEqual(ballotsLeft(s, a.id), 2);
  });
});

describe("vies : limites et exceptions", () => {
  test("perdre une vie sur un éliminé est refusé", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "loss", target: b, cause: "hunter" });
    assert.throws(() => run(s, { type: "record", kind: "loss", target: b }), /déjà éliminé/);
    assert.throws(() => run(s, { type: "record", kind: "loss", target: b, cause: "fire" }), /déjà éliminé/);
    assert.strictEqual(lives(s, b), 0);
  });

  test("soigner un joueur à 2 vies est refusé, et un fantôme ne ressuscite pas", () => {
    let s = game();
    const b = s.players[1].id;
    assert.throws(() => run(s, { type: "record", kind: "heal", target: b }), /2 vies/);
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "loss", target: b, cause: "hunter" });
    assert.throws(() => run(s, { type: "record", kind: "heal", target: b }), /ressuscite/);
    assert.strictEqual(lives(s, b), 0);
  });

  test("deux pertes dans la même manche sont refusées", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    assert.throws(() => run(s, { type: "record", kind: "loss", target: b }), /une seule vie/i);
    assert.strictEqual(lives(s, b), 1);
  });

  test("la manche suivante permet une nouvelle perte", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "openManche", phase: "2" });
    s = run(s, { type: "record", kind: "loss", target: b });
    assert.strictEqual(lives(s, b), 0);
  });

  test("le tir du Chasseur dépasse la limite de la manche", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "loss", target: b, cause: "hunter" });
    assert.strictEqual(lives(s, b), 0);
    assert.match(last(s, "loss").detail, /Tir du Chasseur/);
  });

  test("l'Embrasement dépasse la limite de la manche", () => {
    let s = game();
    const b = s.players[1].id;
    s = run(s, { type: "record", kind: "loss", target: b });
    s = run(s, { type: "record", kind: "loss", target: b, cause: "fire" });
    assert.strictEqual(lives(s, b), 0);
  });
});

describe("joueur en retard", () => {
  test("il rejoint la partie avec le camp de son rôle, 2 vies et pas de PIN", () => {
    let s = game();
    s = run(s, { type: "addPlayer", name: "  Zoé ", role: "Loup simple" });
    const z = s.players.at(-1);
    assert.strictEqual(s.players.length, 7);
    assert.strictEqual(z.name, "Zoé");
    assert.strictEqual(z.camp, "wolf");
    assert.strictEqual(z.pin, null);
    assert.strictEqual(lives(s, z.id), 2);
    s = run(s, { type: "vote", actor: z.id, target: s.players[0].id });
  });

  test("un nom doublon est refusé, sans tenir compte des majuscules", () => {
    const s = game();
    assert.throws(() => run(s, { type: "addPlayer", name: "j0", role: "Voyante" }), /existe déjà/);
    assert.throws(() => run(s, { type: "addPlayer", name: " J0 ", role: "Voyante" }), /existe déjà/);
  });

  test("le nom ou le rôle manquant est refusé", () => {
    const s = game();
    assert.throws(() => run(s, { type: "addPlayer", name: "  ", role: "Voyante" }), /nom et un rôle/);
    assert.throws(() => run(s, { type: "addPlayer", name: "Zoé", role: "" }), /nom et un rôle/);
  });

  test("le 21e joueur est refusé", () => {
    let s = game();
    for (let i = s.players.length; i < 20; i++) s = run(s, { type: "addPlayer", name: "P" + i, role: "Voyante" });
    assert.strictEqual(s.players.length, 20);
    assert.throws(() => run(s, { type: "addPlayer", name: "Dernier", role: "Voyante" }), /Maximum 20/);
    assert.strictEqual(s.players.length, 20);
  });
});

describe("rôle, action en plus, PIN", () => {
  test("corriger un rôle change le pouvoir disponible et laisse une trace", () => {
    let s = game();
    const id = byRole(s, "Voyante");
    assert.ok(availablePowers(s, id).some((p) => p.key === "voyante"));
    s = run(s, { type: "setRole", id, role: "Salvateur" });
    assert.ok(availablePowers(s, id).some((p) => p.key === "salvateur"));
    assert.ok(!availablePowers(s, id).some((p) => p.key === "voyante"));
    assert.deepEqual([last(s, "role").before, last(s, "role").after], ["Voyante", "Salvateur"]);
  });

  test("corriger vers le même rôle ne change rien", () => {
    const s = game();
    assert.strictEqual(run(s, { type: "setRole", id: byRole(s, "Voyante"), role: "Voyante" }), s);
  });

  test("une action en plus rend un pouvoir déjà utilisé, et l'annuler la reprend", () => {
    let s = game();
    const sal = byRole(s, "Salvateur"), [a, b] = s.players;
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a.id] });
    assert.throws(() => run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] }), /déjà utilisé/i);
    s = run(s, { type: "grant", actor: sal, power: "salvateur" });
    assert.strictEqual(left(s, sal, "salvateur"), 1);
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] });
    assert.strictEqual(left(s, sal, "salvateur"), 0);
    s = undo(s, last(s, "grant"));
    assert.strictEqual(left(s, sal, "salvateur"), -1);
  });

  test("accorder une action à un joueur inconnu est refusé", () => {
    assert.throws(() => run(game(), { type: "grant", actor: "nope", power: "salvateur" }), /introuvable/);
  });

  test("réinitialiser un PIN l'efface, le joueur peut en choisir un nouveau", () => {
    let s = game();
    const id = s.players[0].id;
    s = run(s, { type: "setPin", id, pin: { salt: "s1", hash: "h1" } });
    assert.deepEqual(s.players[0].pin, { salt: "s1", hash: "h1" });
    s = run(s, { type: "resetPin", id });
    assert.strictEqual(s.players[0].pin, null);
    s = run(s, { type: "setPin", id, pin: { salt: "s2", hash: "h2" } });
    assert.deepEqual(s.players[0].pin, { salt: "s2", hash: "h2" });
    assert.strictEqual(s.players[1].pin, null);
  });

  test("le droit de vote retiré puis rendu, la note de charme posée puis retirée", () => {
    let s = game();
    const [a, b] = s.players;
    s = run(s, { type: "setFlag", id: a.id, flag: "noVote", value: true });
    assert.throws(() => run(s, { type: "vote", actor: a.id, target: b.id }), /droit de vote/);
    s = run(s, { type: "setFlag", id: a.id, flag: "noVote", value: false });
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    s = run(s, { type: "setFlag", id: a.id, flag: "charmed", value: true });
    assert.strictEqual(s.players[0].charmed, true);
    s = run(s, { type: "setFlag", id: a.id, flag: "charmed", value: false });
    assert.strictEqual(s.players[0].charmed, false);
  });

  test("un réglage inconnu est refusé", () => {
    const s = game();
    assert.throws(() => run(s, { type: "setFlag", id: s.players[0].id, flag: "role", value: "Loup simple" }), /Réglage inconnu/);
  });
});

describe("vote, actions et confessionnal à la main", () => {
  test("fermer puis rouvrir le vote", () => {
    let s = game();
    const [a, b] = s.players;
    s = run(s, { type: "control", patch: { voteOpen: false } });
    assert.throws(() => run(s, { type: "vote", actor: a.id, target: b.id }), /fermé/);
    s = run(s, { type: "control", patch: { voteOpen: true } });
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    assert.strictEqual(ballotsLeft(s, a.id), 1);
  });

  test("fermer puis rouvrir les actions", () => {
    let s = game();
    const sal = byRole(s, "Salvateur"), a = s.players[0].id;
    s = run(s, { type: "control", patch: { actionsOpen: false } });
    assert.throws(() => run(s, { type: "action", actor: sal, power: "salvateur", targets: [a] }), /fermées/);
    s = run(s, { type: "control", patch: { actionsOpen: true } });
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a] });
    assert.strictEqual(left(s, sal, "salvateur"), 0);
  });

  test("fermer puis rouvrir le confessionnal", () => {
    let s = game();
    s = run(s, { type: "control", patch: { confessionalOpen: false } });
    assert.strictEqual(s.control.confessionalOpen, false);
    s = run(s, { type: "control", patch: { confessionalOpen: true } });
    assert.strictEqual(s.control.confessionalOpen, true);
  });

  test("control ignore les champs qui ne sont pas des réglages", () => {
    let s = game();
    s = run(s, { type: "control", patch: { resolving: true, pausedAt: "x", voteOpen: false } });
    assert.strictEqual(s.control.resolving, false);
    assert.strictEqual(s.control.pausedAt, null);
    assert.strictEqual(s.control.voteOpen, false);
  });
});

describe("cloches, pause et décalage", () => {
  const at = (min) => new Date(Date.UTC(2026, 11, 31, 21, min)).toISOString();
  const bellsAt = (s) => s.config.bells.map((b) => b.at);

  test("sonner une cloche ferme tout, rouvrir la manche rend la main", () => {
    let s = game(tenBells([at(0), at(30), at(60)]));
    const [a, b] = s.players;
    s = run(s, { type: "ring", bellId: "b1" });
    assert.ok(s.rung.includes("b1"));
    assert.deepEqual([s.control.voteOpen, s.control.actionsOpen, s.control.resolving], [false, false, true]);
    assert.throws(() => run(s, { type: "vote", actor: a.id, target: b.id }), /fermé/);
    s = run(s, { type: "openManche", phase: "1" });
    assert.deepEqual([s.control.voteOpen, s.control.actionsOpen, s.control.resolving], [true, true, false]);
    assert.strictEqual(s.phase, "1");
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    assert.strictEqual(ballotsLeft(s, a.id), 1);
  });

  test("rouvrir vers une manche inconnue est refusé", () => {
    assert.throws(() => run(game(), { type: "openManche", phase: "99" }), /Manche inconnue/);
  });

  test("la cloche sonnée n'est plus la prochaine cloche", () => {
    let s = game(tenBells([at(0), at(30), at(60)]));
    assert.strictEqual(nextBell(s).id, "b1");
    s = run(s, { type: "ring", bellId: "b1" });
    assert.strictEqual(nextBell(s).id, "b2");
  });

  test("pause puis reprise : les cloches à venir se décalent de la durée de la pause", () => {
    let s = game(tenBells([at(0), at(30), at(60)]));
    const t0 = Date.UTC(2026, 11, 31, 21, 5), pauseMs = 7 * 60000;
    const e0 = { ...env, now: () => new Date(t0).toISOString() };
    const e1 = { ...env, now: () => new Date(t0 + pauseMs).toISOString() };
    s = run(s, { type: "pause" }, e0);
    assert.strictEqual(s.control.pausedAt, new Date(t0).toISOString());
    s = run(s, { type: "resume" }, e1);
    assert.strictEqual(s.control.pausedAt, null);
    assert.deepEqual(bellsAt(s), [at(0), at(37), at(67)]);
  });

  test("la cloche déjà sonnée ne bouge pas à la reprise", () => {
    let s = game(tenBells([at(0), at(30), at(60)]));
    s = run(s, { type: "ring", bellId: "b1" });
    const t0 = Date.UTC(2026, 11, 31, 21, 5);
    s = run(s, { type: "pause" }, { ...env, now: () => new Date(t0).toISOString() });
    s = run(s, { type: "resume" }, { ...env, now: () => new Date(t0 + 600000).toISOString() });
    assert.deepEqual(bellsAt(s), [at(0), at(30), at(70)]);
  });

  test("pauser deux fois garde l'heure de la première pause, reprendre sans pause ne change rien", () => {
    let s = game(tenBells([at(0), at(30)]));
    assert.strictEqual(run(s, { type: "resume" }), s);
    const e0 = { ...env, now: () => new Date(Date.UTC(2026, 11, 31, 21, 5)).toISOString() };
    const e1 = { ...env, now: () => new Date(Date.UTC(2026, 11, 31, 21, 9)).toISOString() };
    s = run(s, { type: "pause" }, e0);
    const again = run(s, { type: "pause" }, e1);
    assert.strictEqual(again.control.pausedAt, s.control.pausedAt);
  });

  test("décaler les cloches avance ou recule les cloches à venir", () => {
    let s = game(tenBells([at(0), at(30), at(60)]));
    s = run(s, { type: "shiftBells", minutes: 5 });
    assert.deepEqual(bellsAt(s), [at(0), at(35), at(65)]);
    s = run(s, { type: "shiftBells", minutes: -10 });
    assert.deepEqual(bellsAt(s), [at(0), at(25), at(55)]);
  });
});
