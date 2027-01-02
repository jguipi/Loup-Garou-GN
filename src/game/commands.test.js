// Chaque commande du moteur, jouée par `apply`. Les refus vérifient le message en français.
import { test, assert, describe } from "vitest";
import { PLAYER_COMMANDS, apply, lives, tally, ballotsLeft, powerLeft, availablePowers, announcements, rumors, inbox, nextBell, vif, publicView, player, GameError } from "./engine.js";
import { powersOf } from "./rules.js";
import { narrate } from "./narrate.js";
import { env, run, byRole, mkGame, toManche } from "../testing/engine.js";

const refused = (s, cmd, message) => {
  try { run(s, cmd); } catch (e) {
    assert.ok(e instanceof GameError, `GameError attendue, reçu ${e}`);
    assert.match(e.message, message);
    return;
  }
  assert.fail(`refus attendu : ${message}`);
};
const mk = (roles, bells = []) => mkGame(roles, { bells });
const loss = (s, target, extra = {}) => run(s, { type: "record", kind: "loss", target, ...extra });
const base = () => mk(["Voyante", "Salvateur", "Reclus", "Cupidon", "Loup simple", "Loup simple"]);

describe("vote", () => {
  test("refus : vote fermé, fantôme, droit perdu, cible éliminée, soi-même, plus de bulletin, joueur inconnu", () => {
    const s = base();
    const [a, b, c] = s.players;
    refused(run(s, { type: "ring" }), { type: "vote", actor: a.id, target: b.id }, /Le vote est fermé\./);
    refused(loss(loss(s, a.id, { cause: "hunter" }), a.id, { cause: "hunter" }), { type: "vote", actor: a.id, target: b.id }, /Un fantôme ne peut plus voter\./);
    refused(run(s, { type: "setFlag", id: a.id, flag: "noVote", value: true }), { type: "vote", actor: a.id, target: b.id }, /Tu as perdu ton droit de vote\./);
    const dead = loss(loss(s, b.id, { cause: "hunter" }), b.id, { cause: "hunter" });
    refused(dead, { type: "vote", actor: a.id, target: b.id }, /J1 est déjà éliminé\(e\)\./);
    refused(s, { type: "vote", actor: a.id, target: a.id }, /Tu ne peux pas voter pour toi\./);
    const two = run(run(s, { type: "vote", actor: a.id, target: b.id }), { type: "vote", actor: a.id, target: c.id });
    refused(two, { type: "vote", actor: a.id, target: b.id }, /Tu n'as plus de bulletin pour cette manche\./);
    refused(s, { type: "vote", actor: "nope", target: b.id }, /Joueur introuvable\./);
  });

  test("annuler un vote rend le bulletin", () => {
    let s = base();
    const [a, b] = s.players;
    s = run(s, { type: "vote", actor: a.id, target: b.id });
    assert.strictEqual(ballotsLeft(s, a.id), 1);
    s = run(s, { type: "void", ref: s.events.at(-1).id });
    assert.strictEqual(ballotsLeft(s, a.id), 2);
    assert.deepEqual(tally(s), []);
  });
});

describe("action", () => {
  test("refus : pouvoir d'un autre, actions fermées, fantôme, Chasseur encore en vie", () => {
    const s = mk(["Voyante", "Chasseur", "Loup simple", "Loup simple", "Reclus", "Saint"]);
    const [voy, chas, , , rec] = s.players;
    refused(s, { type: "action", actor: rec.id, power: "voyante", targets: [voy.id] }, /Ce pouvoir n'est pas le tien\./);
    refused(run(s, { type: "control", patch: { actionsOpen: false } }), { type: "action", actor: voy.id, power: "voyante", targets: [rec.id] }, /Les actions sont fermées\./);
    const ghost = loss(loss(s, voy.id, { cause: "hunter" }), voy.id, { cause: "hunter" });
    refused(ghost, { type: "action", actor: voy.id, power: "voyante", targets: [rec.id] }, /Les fantômes n'ont plus de pouvoir\./);
    refused(s, { type: "action", actor: chas.id, power: "tir", targets: [rec.id] }, /Disponible seulement une fois éliminé\./);
  });

  test("refus : nombre de cibles, doublon, cible éliminée, se viser", () => {
    const s = mk(["Renard", "Voyante", "Reclus", "Saint", "Loup simple", "Loup simple"]);
    const [renard, voy, rec, saint] = s.players;
    refused(s, { type: "action", actor: renard.id, power: "renard", targets: [voy.id] }, /Choisis 3 joueur\(s\) différents\./);
    refused(s, { type: "action", actor: renard.id, power: "renard", targets: [voy.id, voy.id, rec.id] }, /Choisis 3 joueur\(s\) différents\./);
    const dead = loss(loss(s, saint.id, { cause: "hunter" }), saint.id, { cause: "hunter" });
    refused(dead, { type: "action", actor: voy.id, power: "voyante", targets: [saint.id] }, /J3 est déjà éliminé\(e\)\./);
    refused(s, { type: "action", actor: voy.id, power: "voyante", targets: [voy.id] }, /Tu ne peux pas te viser\./);
    refused(s, { type: "action", actor: voy.id, power: "voyante", targets: [] }, /Choisis 1 joueur\(s\) différents\./);
  });

  test("Flûtiste : de 1 à 2 cibles, message avec fourchette", () => {
    const s = mk(["Joueur de flûte", "Voyante", "Reclus", "Loup simple", "Loup simple", "Saint"]);
    refused(s, { type: "action", actor: s.players[0].id, power: "charme", targets: [] }, /Choisis 1 à 2 joueur\(s\) différents\./);
  });

  test("Embrasement refusé avant la manche 2", () => {
    const s = mk(["Pyromane", "Voyante", "Reclus", "Loup simple", "Loup simple", "Saint"]);
    refused(s, { type: "action", actor: s.players[0].id, power: "embrasement" }, /L'Embrasement se lance à partir de la manche 2\./);
  });

  test("choix et texte obligatoires, Chien-loup change de camp", () => {
    let s = mk(["Chien-loup", "Gitane", "Reclus", "Loup simple", "Loup simple", "Saint"]);
    const [chien, gitane] = s.players;
    refused(s, { type: "action", actor: chien.id, power: "camp" }, /Fais un choix\./);
    refused(s, { type: "action", actor: chien.id, power: "camp", choice: "autre" }, /Fais un choix\./);
    s = run(s, { type: "action", actor: chien.id, power: "camp", choice: "wolf" });
    assert.strictEqual(player(s, chien.id).camp, "wolf");
    // la Gitane parle seulement une fois éliminée
    s = loss(loss(s, gitane.id, { cause: "hunter" }), gitane.id, { cause: "hunter" });
    refused(s, { type: "action", actor: gitane.id, power: "gitane" }, /Écris ta question\./);
    refused(s, { type: "action", actor: gitane.id, power: "gitane", text: "   " }, /Écris ta question\./);
    s = run(s, { type: "action", actor: gitane.id, power: "gitane", text: "  Est-il loup ?  " });
    assert.strictEqual(s.events.at(-1).data.text, "Est-il loup ?");
  });

  test("Salvateur : pas deux manches de suite sur la même personne, une seule protection de soi", () => {
    let s = base();
    const sal = byRole(s, "Salvateur"), a = s.players[0], b = s.players[2];
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a.id] });
    s = toManche(s, "2");
    refused(s, { type: "action", actor: sal, power: "salvateur", targets: [a.id] }, /Pas deux manches de suite sur la même personne\./);
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [sal] });
    s = toManche(s, "3");
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [b.id] });
    s = toManche(s, "4");
    refused(s, { type: "action", actor: sal, power: "salvateur", targets: [sal] }, /Tu ne peux te protéger qu'une seule fois\./);
  });

  test("annuler un pouvoir rend la charge", () => {
    let s = base();
    const cupid = byRole(s, "Cupidon"), [a, b] = s.players;
    const power = powersOf("Cupidon")[0];
    s = run(s, { type: "action", actor: cupid, power: "cupidon", targets: [a.id, b.id] });
    assert.strictEqual(powerLeft(s, cupid, power), 0);
    refused(s, { type: "action", actor: cupid, power: "cupidon", targets: [a.id, b.id] }, /Plus de charge\./);
    s = run(s, { type: "void", ref: s.events.at(-1).id });
    assert.strictEqual(powerLeft(s, cupid, power), 1);
    s = run(s, { type: "action", actor: cupid, power: "cupidon", targets: [a.id, b.id] });
    assert.strictEqual(powerLeft(s, cupid, power), 0);
  });

  test("Cupidon peut se désigner lui-même", () => {
    const s = base();
    const cupid = byRole(s, "Cupidon");
    const next = run(s, { type: "action", actor: cupid, power: "cupidon", targets: [cupid, s.players[0].id] });
    assert.deepEqual(next.events.at(-1).data.targets, [cupid, s.players[0].id]);
  });
});

describe("papier de la meute", () => {
  test("un loup rend sa liste en manche 1", () => {
    let s = base();
    const wolf = byRole(s, "Loup simple");
    s = run(s, { type: "wolfPaper", actor: wolf, found: [s.players[0].id, s.players[1].id] });
    const e = s.events.at(-1);
    assert.strictEqual(e.data.power, "meute");
    assert.deepEqual(e.data.found, [s.players[0].id, s.players[1].id]);
  });

  test("refus : pas un loup, deadline passée, liste trop longue, s'inclure", () => {
    const s = base();
    const wolf = byRole(s, "Loup simple"), [a, b, c, d] = s.players;
    refused(s, { type: "wolfPaper", actor: a.id, found: [] }, /Réservé aux loups\./);
    refused(run(s, { type: "ring" }), { type: "wolfPaper", actor: wolf, found: [] }, /La deadline de la meute est passée\./);
    refused({ ...s, phase: "2" }, { type: "wolfPaper", actor: wolf, found: [] }, /La deadline de la meute est passée\./);
    refused(s, { type: "wolfPaper", actor: wolf, found: [a.id, b.id, c.id, d.id] }, /Liste invalide\./);
    refused(s, { type: "wolfPaper", actor: wolf, found: [wolf] }, /Liste invalide\./);
  });
});

describe("rumeur", () => {
  test("ne garde jamais son auteur", () => {
    let s = base();
    const author = s.players[0];
    s = run(s, { type: "rumor", text: "  Quelqu'un ment.  ", actor: author.id, actorName: author.name });
    const e = rumors(s)[0];
    assert.strictEqual(e.detail, "Quelqu'un ment.");
    assert.strictEqual(e.actor, null);
    assert.strictEqual(e.actorName, "Anonyme");
    assert.ok(!JSON.stringify(e).includes(author.id));
    assert.ok(!JSON.stringify(e).includes(author.name));
  });

  test("coupée à 280 caractères, texte vide refusé", () => {
    const s = base();
    assert.strictEqual(rumors(run(s, { type: "rumor", text: "x".repeat(400) }))[0].detail.length, 280);
    refused(s, { type: "rumor", text: "   " }, /Écris une rumeur\./);
    refused(s, { type: "rumor" }, /Écris une rumeur\./);
  });
});

describe("annonce, réponse, note, confession", () => {
  test("annonce : publiée, coupée à 500, vide refusée", () => {
    const s = base();
    const next = run(s, { type: "announce", text: "  Bonsoir.  " });
    assert.strictEqual(announcements(next)[0].detail, "Bonsoir.");
    assert.strictEqual(publicView(next).announcements[0].detail, "Bonsoir.");
    assert.strictEqual(announcements(run(s, { type: "announce", text: "y".repeat(600) }))[0].detail.length, 500);
    refused(s, { type: "announce", text: " " }, /Écris l'annonce\./);
  });

  test("réponse du MJ : arrive dans la boîte du joueur, texte vide et joueur inconnu refusés", () => {
    const s = base();
    const v = byRole(s, "Voyante");
    const next = run(s, { type: "answer", target: v, text: " LOUP ", re: "abc" });
    assert.strictEqual(inbox(next, v)[0].detail, "LOUP");
    assert.strictEqual(inbox(next, v)[0].data.re, "abc");
    refused(s, { type: "answer", target: v, text: "" }, /Écris la réponse\./);
    refused(s, { type: "answer", target: "nope", text: "x" }, /Joueur introuvable\./);
  });

  test("note : événement inconnu ou annulé refusé, texte coupé à 500", () => {
    let s = base();
    refused(s, { type: "annotate", ref: "nope", text: "x" }, /Événement introuvable\./);
    s = run(s, { type: "announce", text: "a" });
    const ann = s.events.at(-1);
    const noted = run(s, { type: "annotate", ref: ann.id, text: "z".repeat(700) });
    assert.strictEqual(noted.events.at(-1).detail.length, 500);
    assert.strictEqual(noted.events.at(-1).data.re, ann.id);
    refused(run(s, { type: "void", ref: ann.id }), { type: "annotate", ref: ann.id, text: "x" }, /Événement introuvable\./);
  });

  test("confession : joueur inconnu refusé", () => {
    refused(base(), { type: "confession", actor: "nope", clipId: "x" }, /Joueur introuvable\./);
  });
});

describe("Vif d'or : refus", () => {
  test("joueur inconnu, fantôme, avantage et mode invalides", () => {
    let s = base();
    const a = s.players[0];
    refused(s, { type: "awardVif", id: "nope" }, /Joueur introuvable\./);
    s = run(s, { type: "awardVif", id: a.id });
    assert.strictEqual(vif(s).holder, a.id);
    refused(s, { type: "useVif", actor: a.id, bonus: "Invisible", mode: "secret" }, /Choisis un avantage\./);
    refused(s, { type: "useVif", actor: a.id, bonus: "Soin", mode: "autre" }, /Choisis en secret ou en public\./);
    refused(loss(loss(s, a.id, { cause: "hunter" }), a.id, { cause: "hunter" }), { type: "useVif", actor: a.id, bonus: "Soin", mode: "secret" }, /Les fantômes n'ont plus de pouvoir\./);
  });
});

describe("PIN", () => {
  test("setPin puis resetPin", () => {
    let s = base();
    const a = s.players[0];
    s = run(s, { type: "setPin", id: a.id, pin: { salt: "s", hash: "h" } });
    assert.deepEqual(player(s, a.id).pin, { salt: "s", hash: "h" });
    s = run(s, { type: "resetPin", id: a.id });
    assert.strictEqual(player(s, a.id).pin, null);
  });
});

describe("record (événement libre du MJ)", () => {
  test("refus : type inconnu, cible manquante, vote invalide, évité sans raison", () => {
    const s = base();
    const [a, b] = s.players;
    const dead = loss(loss(s, b.id, { cause: "hunter" }), b.id, { cause: "hunter" });
    refused(s, { type: "record", kind: "magie", target: a.id }, /Type d'événement inconnu\./);
    refused(s, { type: "record", kind: "loss" }, /Choisis une cible pour cet événement\./);
    refused(dead, { type: "record", kind: "vote", actor: a.id, target: b.id }, /La cible du vote est déjà éliminée\./);
    refused(dead, { type: "record", kind: "vote", actor: b.id, target: a.id }, /Un fantôme ne peut plus voter\./);
    for (const weight of [0, 101, 1.5]) refused(s, { type: "record", kind: "vote", actor: a.id, target: b.id, weight }, /Indique de 1 à 100 bulletins entiers\./);
    refused(s, { type: "record", kind: "avoided", target: a.id }, /Indique pourquoi la mort ou la perte de vie a été évitée\./);
  });

  test("vote du MJ avec poids, note et pouvoir sans cible", () => {
    let s = base();
    const [a, b] = s.players;
    s = run(s, { type: "record", kind: "vote", actor: a.id, target: b.id, weight: 3 });
    assert.deepEqual(tally(s), [[b.id, 3]]);
    s = run(s, { type: "record", kind: "note", detail: "à voir" });
    s = run(s, { type: "record", kind: "power", detail: "info" });
    s = run(s, { type: "record", kind: "avoided", target: a.id, detail: "Salvateur" });
    assert.strictEqual(lives(s, a.id), 2);
  });

  test("perte de vie : refusée si déjà éliminé, une seule par manche, exceptions Chasseur et Embrasement", () => {
    let s = base();
    const a = s.players[0].id;
    s = loss(s, a);
    assert.strictEqual(lives(s, a), 1);
    refused(s, { type: "record", kind: "loss", target: a }, /Une seule vie perdue par manche\./);
    s = loss(s, a, { cause: "hunter", detail: "bang" });
    assert.strictEqual(lives(s, a), 0);
    assert.strictEqual(s.events.at(-1).detail, "Tir du Chasseur : bang");
    refused(s, { type: "record", kind: "loss", target: a, cause: "hunter" }, /Ce joueur est déjà éliminé\./);
    const b = s.players[1].id;
    s = loss(loss(s, b), b, { cause: "fire" });
    assert.strictEqual(lives(s, b), 0);
  });

  test("perte de vie : la cause et l'auteur sont gardés", () => {
    let s = base();
    const a = s.players[0].id, tueur = s.players[1].id;
    s = loss(s, a, { cause: "vote", by: tueur });
    assert.deepEqual(s.events.at(-1).data, { cause: "vote", by: tueur });
  });

  test("soin : refusé sur un joueur à 2 vies ou éliminé, annuler une perte rend la vie", () => {
    let s = base();
    const a = s.players[0].id;
    refused(s, { type: "record", kind: "heal", target: a }, /Ce joueur a déjà ses 2 vies\./);
    s = loss(s, a);
    s = run(s, { type: "record", kind: "heal", target: a });
    assert.strictEqual(lives(s, a), 2);
    const b = s.players[1].id;
    s = loss(loss(s, b, { cause: "hunter" }), b, { cause: "hunter" });
    refused(s, { type: "record", kind: "heal", target: b }, /Un soin ne ressuscite pas un fantôme\./);
    let t = loss(base(), a);
    t = run(t, { type: "void", ref: t.events.at(-1).id });
    assert.strictEqual(lives(t, a), 2);
  });
});

describe("Corrections : annuler, rôle, camp, réglages", () => {
  test("annuler un événement déjà annulé, un événement inconnu ou une annulation est refusé", () => {
    let s = base();
    s = run(s, { type: "announce", text: "x" });
    const ref = s.events.at(-1).id;
    s = run(s, { type: "void", ref });
    refused(s, { type: "void", ref }, /Événement introuvable ou déjà annulé\./);
    refused(s, { type: "void", ref: s.events.at(-1).id }, /Événement introuvable ou déjà annulé\./);
    refused(s, { type: "void", ref: "nope" }, /Événement introuvable ou déjà annulé\./);
  });

  test("changer le rôle, puis annuler rend l'ancien rôle", () => {
    let s = base();
    const a = s.players[0];
    s = run(s, { type: "setRole", id: a.id, role: "Chasseur" });
    assert.strictEqual(player(s, a.id).role, "Chasseur");
    assert.strictEqual(s.events.at(-1).detail, "Voyante → Chasseur");
    const before = s.events.length;
    assert.strictEqual(run(s, { type: "setRole", id: a.id, role: "Chasseur" }), s);
    assert.strictEqual(s.events.length, before);
    s = run(s, { type: "void", ref: s.events.at(-1).id });
    assert.strictEqual(player(s, a.id).role, "Voyante");
    refused(s, { type: "setRole", id: "nope", role: "Saint" }, /Joueur introuvable\./);
  });

  test("annuler un rôle n'écrase pas un rôle changé entre-temps", () => {
    let s = base();
    const a = s.players[0];
    s = run(s, { type: "setRole", id: a.id, role: "Chasseur" });
    const first = s.events.at(-1).id;
    s = run(s, { type: "setRole", id: a.id, role: "Saint" });
    s = run(s, { type: "void", ref: first });
    assert.strictEqual(player(s, a.id).role, "Saint");
  });

  test("changer le camp, puis annuler rend l'ancien camp", () => {
    let s = base();
    const a = s.players[0];
    s = run(s, { type: "setCamp", id: a.id, camp: "wolf" });
    assert.strictEqual(player(s, a.id).camp, "wolf");
    assert.strictEqual(s.events.at(-1).detail, "Village → Loups");
    assert.strictEqual(run(s, { type: "setCamp", id: a.id, camp: "wolf" }), s);
    s = run(s, { type: "void", ref: s.events.at(-1).id });
    assert.strictEqual(player(s, a.id).camp, "village");
    refused(s, { type: "setCamp", id: "nope", camp: "wolf" }, /Joueur introuvable\./);
  });

  test("réglages d'un joueur : drapeaux autorisés seulement", () => {
    let s = base();
    const a = s.players[0].id;
    for (const [flag, value] of [["noVote", true], ["charmed", true], ["notes", "vu"], ["mission", "m"], ["fakeSymbol", true]]) {
      s = run(s, { type: "setFlag", id: a, flag, value });
      assert.strictEqual(player(s, a)[flag], value);
    }
    refused(s, { type: "setFlag", id: a, flag: "role", value: "Saint" }, /Réglage inconnu\./);
  });
});

describe("addPlayer", () => {
  test("ajoute un joueur en retard avec le camp de son rôle", () => {
    let s = base();
    s = run(s, { type: "addPlayer", name: "  Zoé ", role: "Loup simple" });
    const z = s.players.at(-1);
    assert.strictEqual(z.name, "Zoé");
    assert.strictEqual(z.camp, "wolf");
    assert.strictEqual(lives(s, z.id), 2);
    assert.strictEqual(s.players.length, 7);
  });

  test("refus : nom ou rôle manquant, doublon (sans égard à la casse), 21e joueur", () => {
    const s = base();
    refused(s, { type: "addPlayer", name: " ", role: "Saint" }, /Indique un nom et un rôle\./);
    refused(s, { type: "addPlayer", name: "Zoé" }, /Indique un nom et un rôle\./);
    refused(s, { type: "addPlayer", name: "j1", role: "Saint" }, /Ce nom existe déjà\./);
    const full = mk(Array(20).fill("Saint"));
    refused(full, { type: "addPlayer", name: "Vingt-et-un", role: "Saint" }, /Maximum 20 joueurs\./);
    assert.strictEqual(run(mk(Array(19).fill("Saint")), { type: "addPlayer", name: "Vingt", role: "Saint" }).players.length, 20);
  });
});

describe("removePlayer", () => {
  test("retire un joueur qui n'a encore rien fait, même arrivé en retard", () => {
    let s = run(base(), { type: "addPlayer", name: "Zoé", role: "Saint" });
    s = run(s, { type: "removePlayer", id: s.players.at(-1).id });
    assert.strictEqual(s.players.length, 6);
    assert.ok(!s.players.some((p) => p.name === "Zoé"));
  });

  test("refus : joueur inconnu, ou déjà cité dans le journal (acteur, cible, liste d'un pouvoir)", () => {
    const s = base();
    refused(s, { type: "removePlayer", id: "nope" }, /Joueur introuvable\./);
    const [a, b, c] = s.players.map((p) => p.id);
    refused(run(s, { type: "vote", actor: a, target: b }), { type: "removePlayer", id: a }, /apparaît déjà dans le journal/);
    refused(run(s, { type: "vote", actor: a, target: b }), { type: "removePlayer", id: b }, /apparaît déjà dans le journal/);
    const loves = run(s, { type: "action", actor: s.players[3].id, power: "cupidon", targets: [a, c] });
    refused(loves, { type: "removePlayer", id: c }, /enlève-lui ses 2 vies/);
  });
});

describe("action en plus", () => {
  test("donne une charge de plus, annulable, joueur inconnu refusé", () => {
    let s = base();
    const sal = byRole(s, "Salvateur"), a = s.players[0].id;
    const power = powersOf("Salvateur")[0];
    s = run(s, { type: "action", actor: sal, power: "salvateur", targets: [a] });
    assert.strictEqual(powerLeft(s, sal, power), 0);
    s = run(s, { type: "grant", actor: sal, power: "salvateur" });
    assert.strictEqual(powerLeft(s, sal, power), 1);
    assert.strictEqual(availablePowers(s, sal)[0].reason, "");
    s = run(s, { type: "void", ref: s.events.at(-1).id });
    assert.strictEqual(powerLeft(s, sal, power), 0);
    refused(s, { type: "grant", actor: "nope", power: "salvateur" }, /Joueur introuvable\./);
  });
});

describe("contrôle de la partie", () => {
  test("ouvrir et fermer vote, actions et confessionnal, régler le brouillard", () => {
    let s = base();
    s = run(s, { type: "control", patch: { voteOpen: false, actionsOpen: false, confessionalOpen: false, brouillard: 2 } });
    assert.deepEqual(s.control, { voteOpen: false, actionsOpen: false, confessionalOpen: false, resolving: false, pausedAt: null, brouillard: 2 });
    s = run(s, { type: "control", patch: { voteOpen: true } });
    assert.strictEqual(s.control.voteOpen, true);
  });

  test("le MJ ne peut pas forcer les champs internes", () => {
    const s = run(base(), { type: "control", patch: { resolving: true, pausedAt: "x", voteOpen: false } });
    assert.strictEqual(s.control.resolving, false);
    assert.strictEqual(s.control.pausedAt, null);
    assert.strictEqual(s.control.voteOpen, false);
  });

  test("réglages de la partie : seules les clés permises changent", () => {
    let s = base();
    s = run(s, { type: "setConfig", patch: { ballots: 3, confessionLimit: 0, confessionSeconds: 30, symbol: "🐺", code: "HACK" } });
    assert.deepEqual([s.config.ballots, s.config.confessionLimit, s.config.confessionSeconds, s.config.symbol, s.config.code], [3, 0, 30, "🐺", "ABCD"]);
    assert.strictEqual(ballotsLeft(s, s.players[0].id), 3);
  });

  test("conclure : résultat, notes, victoires solitaires gardées si non redonnées", () => {
    let s = base();
    const a = s.players[0].id;
    s = run(s, { type: "conclude", winner: "village", notes: "beau jeu", solos: [a] });
    assert.deepEqual(s.conclusion, { winner: "village", notes: "beau jeu", solos: [a] });
    s = run(s, { type: "conclude", winner: "wolf", notes: "" });
    assert.deepEqual(s.conclusion, { winner: "wolf", notes: "", solos: [a] });
    s = run(s, { type: "conclude", winner: "wolf", notes: "", solos: [] });
    assert.deepEqual(s.conclusion.solos, []);
  });

  test("terminer la partie : refusée sans résultat, ferme votes et actions, texte mis à jour sans doublon, rouvrable", () => {
    let s = base();
    refused(s, { type: "endGame", message: "Bravo" }, /Choisis d'abord le résultat/);
    s = run(s, { type: "conclude", winner: "village", notes: "secret MJ", solos: [] });
    s = run(s, { type: "endGame", message: "Bravo", info: "Merci", reveal: false });
    assert.deepEqual(s.ending, { message: "Bravo", info: "Merci", reveal: false });
    assert.strictEqual(s.control.voteOpen, false);
    assert.strictEqual(s.control.actionsOpen, false);
    refused(s, { type: "vote", actor: s.players[0].id, target: s.players[1].id }, /Le vote est fermé/);
    const bells = s.events.length;
    s = run(s, { type: "endGame", message: "Bravo à tous", info: "", reveal: true });
    assert.strictEqual(s.events.length, bells, "une 2e fois met le texte à jour sans nouvel événement");
    assert.strictEqual(s.ending.message, "Bravo à tous");
    s = run(s, { type: "reopenGame" });
    assert.strictEqual(s.ending, null);
    assert.strictEqual(s.control.voteOpen, false, "le MJ rouvre lui-même les votes");
  });

  test("écran de la maison : la fin montre le texte du MJ, les rôles seulement si reveal, jamais les notes privées", () => {
    let s = run(base(), { type: "conclude", winner: "village", notes: "NOTE-PRIVEE", solos: [] });
    assert.strictEqual(publicView(s).ending, null);
    s = run(s, { type: "endGame", message: "Bravo", info: "Merci à tous", reveal: false });
    let view = publicView(s);
    assert.deepEqual([view.ending.result, view.ending.message, view.ending.info, view.ending.reveal], ["Victoire du village", "Bravo", "Merci à tous", null]);
    assert.ok(!JSON.stringify(view).includes("Voyante"), "pas de rôle sans reveal");
    assert.ok(!JSON.stringify(view).includes("NOTE-PRIVEE"));
    view = publicView(run(s, { type: "endGame", message: "Bravo", info: "", reveal: true }));
    assert.strictEqual(view.ending.reveal.find((p) => p.name === "J0").role, "Voyante");
  });

  test("commande inconnue refusée", () => {
    refused(base(), { type: "triche" }, /Commande inconnue : triche/);
  });
});

describe("cloches, manches, pause", () => {
  const bells = [
    { id: "b1", label: "Intervention 1 : début", at: "2026-12-31T20:30:00.000Z" },
    { id: "b2", label: "Intervention 2 : quête", at: "2026-12-31T20:45:00.000Z" },
    { id: "b3", label: "Intervention 3 : fin", at: "2026-12-31T21:05:00.000Z" },
  ];
  const game = () => mk(["Voyante", "Salvateur", "Reclus", "Loup simple", "Loup simple", "Saint"], bells);
  const at = (s, id) => s.config.bells.find((b) => b.id === id).at;

  test("l'intervention 1 est sonnée au lancement", () => {
    const s = game();
    assert.deepEqual(s.rung, ["b1"]);
    assert.strictEqual(nextBell(s).id, "b2");
  });

  test("sonner ferme vote et actions et passe en résolution, puis rouvrir la manche rattrape", () => {
    let s = game();
    s = run(s, { type: "ring", bellId: "b2" });
    assert.deepEqual(s.rung, ["b1", "b2"]);
    assert.deepEqual([s.control.voteOpen, s.control.actionsOpen, s.control.resolving], [false, false, true]);
    assert.strictEqual(s.events.at(-1).data.bell, "b2");
    s = run(s, { type: "openManche", phase: "1" });
    assert.deepEqual([s.control.voteOpen, s.control.actionsOpen, s.control.resolving], [true, true, false]);
    assert.strictEqual(s.phase, "1");
    s = run(s, { type: "openManche", phase: "2" });
    assert.strictEqual(s.phase, "2");
    assert.strictEqual(s.events.at(-1).data.open, "2");
  });

  test("sonner sans cloche précisée prend la prochaine, une cloche déjà sonnée n'est pas comptée deux fois", () => {
    let s = game();
    s = run(s, { type: "ring" });
    assert.deepEqual(s.rung, ["b1", "b2"]);
    s = run(s, { type: "ring", bellId: "b2" });
    assert.deepEqual(s.rung, ["b1", "b2"]);
    s = run(s, { type: "ring", bellId: "inconnue" });
    assert.deepEqual(s.rung, ["b1", "b2", "b3"]);
    s = run(s, { type: "ring" });
    assert.deepEqual(s.rung, ["b1", "b2", "b3"]);
    assert.strictEqual(s.events.at(-1).detail, "Cloche");
  });

  test("manche inconnue refusée", () => {
    refused(game(), { type: "openManche", phase: "9" }, /Manche inconnue\./);
  });

  test("décaler les cloches : seules les cloches à venir bougent", () => {
    let s = game();
    s = run(s, { type: "shiftBells", minutes: 5 });
    assert.strictEqual(at(s, "b1"), "2026-12-31T20:30:00.000Z");
    assert.strictEqual(at(s, "b2"), "2026-12-31T20:50:00.000Z");
    assert.strictEqual(at(s, "b3"), "2026-12-31T21:10:00.000Z");
    s = run(s, { type: "shiftBells", minutes: -10 });
    assert.strictEqual(at(s, "b2"), "2026-12-31T20:40:00.000Z");
  });

  test("pause puis reprise : les cloches restantes se décalent de la durée de la pause", () => {
    let s = game();
    const times = ["2026-12-31T21:00:00.000Z", "2026-12-31T21:10:00.000Z"];
    let i = 0;
    const clockEnv = { ...env, now: () => times[i++] };
    s = apply(s, { type: "pause" }, clockEnv);
    assert.strictEqual(s.control.pausedAt, times[0]);
    assert.strictEqual(apply(s, { type: "pause" }, clockEnv), s, "pause deux fois ne change rien");
    assert.strictEqual(i, 1);
    s = apply(s, { type: "resume" }, clockEnv);
    assert.strictEqual(s.control.pausedAt, null);
    assert.strictEqual(at(s, "b1"), "2026-12-31T20:30:00.000Z");
    assert.strictEqual(at(s, "b2"), "2026-12-31T20:55:00.000Z");
    assert.strictEqual(at(s, "b3"), "2026-12-31T21:15:00.000Z");
  });

  test("reprise sans pause ne change rien", () => {
    const s = game();
    assert.strictEqual(run(s, { type: "resume" }), s);
  });
});

describe("Infect : convertir remplace une attaque", () => {
  const infect = () => mkGame(["Infect Père des Loups", "Loup simple", "Voyante", "Soldat", "Idiot", "Salvateur"], { env });
  const play = (s, power, to) => run(s, { type: "action", actor: s.players[0].id, power, targets: [s.players[to].id] });
  const cards = (s) => availablePowers(s, s.players[0].id).find((p) => p.key === "attaque").left;
  test("chaque conversion use une carte Attaque", () => {
    let s = play(infect(), "infect", 2);
    assert.equal(cards(s), 2);
    s = play(play(toManche(s, "2"), "attaque", 3), "attaque", 4);
    assert.equal(cards(s), 0);
  });
  test("sans carte Attaque restante, pas de conversion", () => {
    let s = infect();
    for (const ph of ["1", "2", "3"]) { s = play(s, "attaque", 2 + Number(ph)); if (ph !== "3") s = toManche(s, String(Number(ph) + 1)); }
    refused(s, { type: "action", actor: s.players[0].id, power: "infect", targets: [s.players[2].id] }, /remplace une carte Attaque/);
  });
});

test("bellTimes : après minuit c'est le lendemain, et une partie sans MJ lancée en retard commence maintenant", async () => {
  const { bellTimes } = await import("./rules.js");
  const now = new Date(2026, 11, 31, 22, 0);
  const local = (iso) => new Date(iso);
  const after = bellTimes(["23:00", "23:50", "00:20"], false, now).map(local);
  assert.equal(after[2].getDate(), 1);
  assert.ok(after[0] < after[1] && after[1] < after[2]);
  const late = bellTimes(["20:30", "20:45"], true, now).map(local); // 1 h 30 de retard
  assert.equal(late[0].getTime(), now.getTime());
  assert.equal(late[1].getTime() - late[0].getTime(), 15 * 60000);
  assert.equal(bellTimes(["20:30"], false, now).map(local)[0].getHours(), 20); // avec MJ : inchangé
});

test("par défaut : 1 bulletin par joueur et par manche", async () => {
  const { newState } = await import("./engine.js");
  let s = newState({ code: "ABCD", gm: {}, bells: [], players: ["Voyante", "Salvateur", "Reclus"].map((role, i) => ({ name: "J" + i, role })) }, env);
  s = run(s, { type: "vote", actor: s.players[0].id, target: s.players[1].id });
  refused(s, { type: "vote", actor: s.players[0].id, target: s.players[2].id }, /plus de bulletin/);
  assert.equal(ballotsLeft(toManche(s, "2"), s.players[0].id), 1); // un bulletin neuf à la manche suivante
});

describe("changeSymbol : un symbole impossible à faire", () => {
  const pack = () => mkGame(["Loup simple", "Loup simple", "Loup dormant", "Voyante", "Idiot", "Salvateur"], { symbol: "Geste : se gratter le coude droit en terminant une phrase.", env });
  const id = (s, i) => s.players[i].id;
  const change = (s, i) => run(s, { type: "changeSymbol", actor: id(s, i) });

  test("un loup change le symbole pour toute la meute : nouveau texte, jamais un objet, message aux loups actifs", () => {
    const s = change(pack(), 0);
    assert.notEqual(s.config.symbol, "Geste : se gratter le coude droit en terminant une phrase.");
    assert.match(s.config.symbol, /^(Geste|Phrase de code) : /);
    for (const i of [0, 1]) assert.ok(inbox(s, id(s, i)).some((e) => e.detail.includes(s.config.symbol)), "loup prévenu");
    assert.equal(inbox(s, id(s, 2)).length, 0, "le Loup dormant n'a pas de symbole");
    assert.equal(inbox(s, id(s, 3)).length, 0, "le village n'apprend rien");
  });

  test("une seule fois par partie, quel que soit le loup", () => {
    const s = change(pack(), 0);
    refused(s, { type: "changeSymbol", actor: id(s, 1) }, /déjà été changé/);
    refused(toManche(s, "2"), { type: "changeSymbol", actor: id(s, 0) }, /déjà été changé/);
  });

  test("refus : village, Loup dormant, loup éliminé, partie sans symbole", () => {
    const s = pack();
    refused(s, { type: "changeSymbol", actor: id(s, 3) }, /Seuls les loups/);
    refused(s, { type: "changeSymbol", actor: id(s, 2) }, /Seuls les loups/);
    let dead = run(s, { type: "record", kind: "loss", target: id(s, 0), cause: "hunter" });
    dead = run(dead, { type: "record", kind: "loss", target: id(s, 0), cause: "hunter" });
    refused(dead, { type: "changeSymbol", actor: id(s, 0) }, /fantômes/);
    refused(mkGame(["Loup simple", "Voyante", "Idiot"], { env }), { type: "changeSymbol", actor: mkGame(["Loup simple"], { env }).players[0].id }, /Joueur introuvable|Seuls les loups/);
  });

  test("annuler le changement rend l'ancien symbole, et le changement est dans le récit", () => {
    const s = change(pack(), 0);
    const e = s.events.find((x) => x.kind === "symbol");
    assert.equal(run(s, { type: "void", ref: e.id }).config.symbol, "Geste : se gratter le coude droit en terminant une phrase.");
    assert.match(narrate(e), /fait changer le symbole de meute/);
  });

  test("le MJ ne peut pas le faire à la place d'un loup (commande de joueur), l'écran de la maison ne voit pas le symbole", () => {
    assert.ok(PLAYER_COMMANDS.includes("changeSymbol"));
    assert.equal(JSON.stringify(publicView(change(pack(), 0))).includes("Geste"), false);
  });
});

test("defaultTimes : la première intervention est à l'heure donnée, les autres suivent avec les écarts par défaut", async () => {
  const { defaultTimes } = await import("./rules.js");
  assert.deepEqual(defaultTimes(8, "14:07"), ["14:07", "14:22", "14:42", "15:02", "15:22"]);
  assert.deepEqual(defaultTimes(6, "14:07"), ["14:07", "14:22", "14:37", "14:52", "15:07"]);
  assert.deepEqual(defaultTimes(8, new Date(2026, 11, 31, 23, 50)), ["23:50", "00:05", "00:25", "00:45", "01:05"]); // après minuit
  assert.equal(defaultTimes(6)[0], new Date().toTimeString().slice(0, 5)); // sans heure : maintenant
});
