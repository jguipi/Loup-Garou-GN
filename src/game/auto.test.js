// Partie sans MJ (bêta) : l'app résout la manche à la cloche, dans l'ordre des règles.
import { describe, test, expect } from "vitest";
import { announcements, currentQuest, inbox, isActive, liveEvents, lives, player, publicView, questTask, rumors } from "./engine.js";
import { readFileSync } from "node:fs";
import { autoDue, autoResolve, autoSkip, needsGmToPlay } from "./auto.js";
import { parseScenarios } from "./rules.js";
import { byRole, env, mkGame, run, toManche } from "../testing/engine.js";

const ROLES = ["Loup simple", "Loup simple", "Salvateur", "Soldat", "Voyante", "Idiot"];
const game = (roles = ROLES, opts = {}) => mkGame(roles, { auto: true, ...opts });
const id = (s, i) => s.players[i].id;
const attack = (s, from, to) => run(s, { type: "action", actor: id(s, from), power: "attaque", targets: [id(s, to)] });
const vote = (s, from, to) => run(s, { type: "vote", actor: id(s, from), target: id(s, to) });
const texts = (s) => announcements(s).map((e) => e.detail).join("\n");

describe("attaques", () => {
  test("une attaque fait perdre 1 vie, une seule même à deux loups", () => {
    let s = attack(attack(game(), 0, 4), 1, 4);
    s = autoResolve(s, env);
    expect(lives(s, id(s, 4))).toBe(1);
    expect(s.phase).toBe("2");
    expect(s.control).toMatchObject({ voteOpen: true, actionsOpen: true, resolving: false });
  });

  test("le Salvateur protège, le Soldat ignore sa première attaque seulement", () => {
    const s0 = game();
    let s = run(s0, { type: "action", actor: id(s0, 2), power: "salvateur", targets: [id(s0, 4)] });
    s = attack(attack(s, 0, 4), 1, 3);
    s = autoResolve(s, env);
    expect(lives(s, id(s, 4))).toBe(2);
    expect(lives(s, id(s, 3))).toBe(2);
    s = autoResolve(attack(s, 0, 3), env);
    expect(lives(s, id(s, 3))).toBe(1);
  });

  test("un loup bloqué par le Loup empoisonneur n'attaque pas", () => {
    let s = game(["Loup simple", "Loup empoisonneur", "Salvateur", "Soldat", "Voyante", "Idiot"]);
    s = attack(s, 0, 4);
    s = run(s, { type: "action", actor: id(s, 1), power: "bloque", targets: [id(s, 0)] });
    s = autoResolve(s, env);
    expect(lives(s, id(s, 4))).toBe(2);
  });
});

describe("vote", () => {
  test("le plus voté perd 1 vie", () => {
    let s = vote(vote(game(), 0, 4), 1, 4);
    s = autoResolve(vote(s, 2, 3), env);
    expect(lives(s, id(s, 4))).toBe(1);
    expect(lives(s, id(s, 3))).toBe(2);
  });

  test("égalité : personne ne perd de vie", () => {
    const s = autoResolve(vote(vote(game(), 0, 4), 1, 3), env);
    expect(s.players.map((p) => lives(s, p.id))).toEqual([2, 2, 2, 2, 2, 2]);
    expect(texts(s)).toContain("Égalité au vote");
  });

  test("l'Idiot garde ses vies mais perd son droit de vote", () => {
    const s = autoResolve(vote(vote(game(), 0, 5), 1, 5), env);
    expect(lives(s, id(s, 5))).toBe(2);
    expect(player(s, id(s, 5)).noVote).toBe(true);
  });

  test("le bilan public n'annonce jamais un rôle", () => {
    const s = autoResolve(vote(vote(game(), 0, 4), 1, 4), env);
    expect(texts(s)).toContain("Blessé(e)s : J4.");
    expect(texts(s)).not.toMatch(/Voyante|Loup/);
  });
});

describe("informations et pouvoirs", () => {
  test("la Voyante reçoit LOUP pour un loup, dans sa boîte", () => {
    const s0 = game();
    const s = autoResolve(run(s0, { type: "action", actor: id(s0, 4), power: "voyante", targets: [id(s0, 0)] }), env);
    expect(inbox(s, id(s, 4)).map((e) => e.detail)).toEqual(["Enquête sur J0 : LOUP"]);
  });

  test("la Sorcière soigne la victime de la même manche", () => {
    let s = game(["Loup simple", "Loup simple", "Sorcière", "Soldat", "Voyante", "Idiot"]);
    s = attack(s, 0, 4);
    s = run(s, { type: "action", actor: id(s, 2), power: "soin", targets: [id(s, 4)] });
    expect(lives(autoResolve(s, env), id(s, 4))).toBe(2);
  });

  test("le Chasseur éliminé est prévenu et son tir est appliqué à la manche suivante", () => {
    let s = game(["Loup simple", "Loup simple", "Chasseur", "Soldat", "Voyante", "Idiot"]);
    s = autoResolve(attack(attack(s, 0, 2), 1, 2), env);
    s = autoResolve(attack(attack(s, 0, 2), 1, 2), env); // 2e vie
    expect(isActive(s, id(s, 2))).toBe(false);
    expect(inbox(s, id(s, 2)).some((e) => /Tire sur un joueur/.test(e.detail))).toBe(true);
    s = autoResolve(run(s, { type: "action", actor: id(s, 2), power: "tir", targets: [id(s, 4)] }), env);
    expect(lives(s, id(s, 4))).toBe(1);
  });

  test("le lien des amoureux joue en chaîne", () => {
    let s = game(["Loup simple", "Loup simple", "Cupidon", "Soldat", "Voyante", "Idiot"]);
    s = run(s, { type: "action", actor: id(s, 2), power: "cupidon", targets: [id(s, 3), id(s, 4)] });
    s = autoResolve(s, env);
    s = autoResolve(vote(vote(s, 0, 4), 1, 4), env);
    s = autoResolve(vote(vote(s, 0, 4), 1, 4), env);
    expect(lives(s, id(s, 4))).toBe(0);
    expect(lives(s, id(s, 3))).toBe(1);
  });

  test("meute complète : une carte Attaque en plus pour un loup", () => {
    const s0 = game();
    let s = run(s0, { type: "wolfPaper", actor: id(s0, 0), found: [id(s0, 1)] });
    s = run(s, { type: "wolfPaper", actor: id(s0, 1), found: [id(s0, 0)] });
    expect(liveEvents(autoResolve(s, env)).filter((e) => e.kind === "grant")).toHaveLength(1);
  });

  test("meute incomplète : pas de bonus", () => {
    const s0 = game();
    const s = run(s0, { type: "wolfPaper", actor: id(s0, 0), found: [id(s0, 1)] });
    expect(liveEvents(autoResolve(s, env)).filter((e) => e.kind === "grant")).toHaveLength(0);
  });
});

describe("la partie", () => {
  test("va jusqu'au conseil final puis conclut avec le décompte des vies des loups", () => {
    let s = game();
    const phases = [];
    while (!s.conclusion.winner) { phases.push(s.phase); s = autoResolve(s, env); }
    expect(phases).toEqual(["1", "2", "3", "4"]);
    expect(s.conclusion.winner).toBe("wolf"); // aucun loup n'a perdu de vie
    expect(texts(s)).toContain("Fin de la partie");
    expect(s.control).toMatchObject({ voteOpen: false, actionsOpen: false });
    expect(autoDue(s, Date.now() + 1e12)).toBe(false); // plus aucune résolution, même cloches dépassées
    const view = publicView(s);
    expect(view.ending.result).toBe("Victoire des loups"); // l'écran de la maison montre la fin sans commande du MJ
    expect(view.timeline.ended).toBe(true);
  });

  test("s'arrête dès que tous les loups sont éliminés", () => {
    let s = game(["Loup simple", "Voyante", "Salvateur", "Reclus", "Chasseur", "Idiot"]);
    s = run(s, { type: "record", kind: "loss", target: id(s, 0) });
    s = toManche(s, "2");
    s = run(s, { type: "record", kind: "loss", target: id(s, 0) });
    s = autoResolve(s, env);
    expect(s.conclusion.winner).toBe("village");
    expect(s.phase).toBe("2");
  });

  test("un rôle solitaire gagnant est noté avec le vainqueur", () => {
    let s = game(["Loup simple", "Voyante", "Salvateur", "Reclus", "Chasseur", "Bouffon"]);
    for (let manche = 0; manche < 2; manche++) s = autoResolve(vote(vote(s, 0, 5), 1, 5), env);
    while (!s.conclusion.winner) s = autoResolve(s, env);
    expect(s.conclusion.solos).toEqual([id(s, 5)]);
  });

  test("l'écran de la maison ne reçoit aucun secret de la résolution", () => {
    const s0 = game();
    const s = autoResolve(run(s0, { type: "action", actor: id(s0, 4), power: "voyante", targets: [id(s0, 0)] }), env);
    expect(JSON.stringify(publicView(s))).not.toMatch(/Voyante|Loup|LOUP|answer|Enquête/);
  });

  test("rumeurs : une seule lue par cloche, tirée parmi celles de la manche, puis la boîte est effacée", () => {
    const rumor = (s, text) => run(s, { type: "rumor", text });
    const read = (s) => announcements(s).map((e) => e.detail).filter((t) => t.startsWith("📜"));
    let s = autoResolve(rumor(rumor(game(), "Vieille A"), "Vieille B"), env);
    expect(read(s)).toHaveLength(1);
    expect(rumors(s)).toEqual([]); // effacées, même celle qui n'a pas été lue
    s = autoResolve(s, env);
    expect(read(s)).toHaveLength(1); // boîte vide : rien à lire
    s = autoResolve(rumor(s, "Nouvelle"), env);
    expect(read(s).at(-1)).toBe("📜 Rumeur : Nouvelle");
    expect(rumors(s)).toEqual([]);
  });
});

describe("quêtes", () => {
  const QUESTS = [
    { name: "Dessin dans le dos", kind: "coopérative", duration: "5 à 8 minutes", howNoGm: "Le premier choisit un mot.", scenario: true },
    { name: "Beer pong", kind: "duel de champions", duration: "5 à 8 minutes", howNoGm: "Formez 2 équipes.", scenario: false },
    { name: "Mime en équipe", kind: "coopérative", duration: "5 minutes", howNoGm: "Un joueur mime.", scenario: false },
  ];
  const SEVEN = [...ROLES, "Reclus"];
  const quests = (s) => announcements(s).map((e) => e.detail).filter((t) => t.startsWith("🎯"));
  // 7 joueurs, manche 1 résolue : la quête 1 est proposée, et s'applique à la manche 2.
  const started = (name) => run(autoResolve(game(SEVEN, { quests: QUESTS }), env), { type: "pickQuest", name });
  const cmd = (s, c) => run(s, c);
  const secrets = (s) => JSON.stringify(publicView(s));

  test("à 7 joueurs : 2 quêtes proposées après les manches 1 à 3, celles du scénario d'abord, pas de répétition", () => {
    let s = autoResolve(game(SEVEN, { quests: QUESTS }), env);
    expect(quests(s)).toEqual(["🎯 Quête 1 : choisissez ensemble sur l'ordinateur de la salle, Dessin dans le dos ou Beer pong."]);
    s = autoResolve(cmd(s, { type: "pickQuest", name: "Dessin dans le dos" }), env);
    expect(quests(s).at(-1)).toBe("🎯 Quête 2 : choisissez ensemble sur l'ordinateur de la salle, Beer pong ou Mime en équipe.");
    s = autoResolve(autoResolve(s, env), env);
    expect(quests(s).filter((t) => t.includes("choisissez"))).toHaveLength(3);
    expect(s.phase).toBe("4");
  });

  test("à moins de 7 joueurs : une seule quête, après la manche 2", () => {
    let s = autoResolve(game(ROLES, { quests: QUESTS }), env);
    expect(quests(s)).toEqual([]);
    s = autoResolve(s, env);
    expect(quests(s)).toHaveLength(1);
    s = autoResolve(s, env);
    expect(quests(s)).toHaveLength(1);
  });

  test("pas de quête dans une ancienne sauvegarde sans liste", () => {
    const s0 = game(SEVEN);
    delete s0.config.quests;
    expect(quests(autoResolve(s0, env))).toEqual([]);
  });

  test("on ne joue qu'une quête proposée, et plus rien après la cloche", () => {
    const s = autoResolve(game(SEVEN, { quests: QUESTS }), env);
    expect(() => cmd(s, { type: "pickQuest", name: "Mime en équipe" })).toThrow(/proposées/);
    const rung = cmd(cmd(s, { type: "pickQuest", name: "Beer pong" }), { type: "ring" });
    expect(() => cmd(rung, { type: "questResult", team: 0 })).toThrow(/la cloche a sonné/);
  });

  test("coopérative réussie : le nom choisi à main levée prend Immunité en secret, et ignore l'attaque suivante", () => {
    let s = cmd(started("Dessin dans le dos"), { type: "questResult", success: true });
    s = cmd(s, { type: "questGive", target: id(s, 4) });
    expect(texts(s)).toMatch(/J4 reçoit le bonus du village/);
    expect(questTask(s, id(s, 4))).toMatchObject({ kind: "bonus" });
    s = cmd(s, { type: "questBonus", actor: id(s, 4), bonus: "Immunité" });
    expect(questTask(s, id(s, 4))).toBeNull();
    expect(secrets(s)).not.toMatch(/Immunité/);
    s = autoResolve(attack(s, 0, 4), env);
    expect(lives(s, id(s, 4))).toBe(2);
  });

  test("le bonus vaut seulement pour la manche suivante", () => {
    let s = cmd(started("Dessin dans le dos"), { type: "questResult", success: true });
    s = cmd(cmd(s, { type: "questGive", target: id(s, 4) }), { type: "questBonus", actor: id(s, 4), bonus: "Immunité" });
    s = autoResolve(s, env);
    s = autoResolve(attack(s, 0, 4), env);
    expect(lives(s, id(s, 4))).toBe(1);
  });

  test("coopérative échouée : les loups votent en secret, Veto annule le vote du village", () => {
    let s = cmd(started("Dessin dans le dos"), { type: "questResult", success: false });
    expect(questTask(s, id(s, 0))).toMatchObject({ kind: "wolf" });
    expect(questTask(s, id(s, 2))).toBeNull();
    expect(() => cmd(s, { type: "questVote", actor: id(s, 2), choice: "Veto" })).toThrow(/ne te concerne pas/);
    s = cmd(s, { type: "questVote", actor: id(s, 0), choice: "Veto" });
    s = cmd(s, { type: "questVote", actor: id(s, 1), choice: "Veto" });
    expect(inbox(s, id(s, 0)).at(-1).detail).toBe("Avantage des loups : Veto.");
    expect(secrets(s)).not.toMatch(/Veto/);
    for (const from of [0, 1, 2]) s = vote(s, from, 3);
    s = autoResolve(s, env);
    expect(lives(s, id(s, 3))).toBe(2);
    expect(texts(s)).toMatch(/Veto des loups : le vote du village ne compte pas/);
  });

  test("Brouillard : la prochaine enquête sur un loup dit PAS LOUP, une seule fois", () => {
    let s = cmd(started("Dessin dans le dos"), { type: "questResult", success: false });
    s = cmd(cmd(s, { type: "questVote", actor: id(s, 0), choice: "Brouillard" }), { type: "questVote", actor: id(s, 1), choice: "Brouillard" });
    expect(s.control.brouillard).toBe(1);
    const seer = (st) => run(st, { type: "action", actor: id(st, 4), power: "voyante", targets: [id(st, 0)] });
    s = autoResolve(seer(s), env);
    expect(inbox(s, id(s, 4)).at(-1).detail).toBe("Enquête sur J0 : PAS LOUP");
    expect(s.control.brouillard).toBe(0);
    s = autoResolve(seer(s), env);
    expect(inbox(s, id(s, 4)).at(-1).detail).toBe("Enquête sur J0 : LOUP");
  });

  test("Mouchard et Silence : le loup apprend le rôle, la cible perd son pouvoir", () => {
    let s = cmd(started("Dessin dans le dos"), { type: "questResult", success: false });
    s = cmd(cmd(s, { type: "questVote", actor: id(s, 0), choice: "Mouchard", target: id(s, 4) }), { type: "questVote", actor: id(s, 1), choice: "Mouchard", target: id(s, 4) });
    expect(inbox(s, id(s, 0)).some((e) => e.detail === "Mouchard : J4 est Voyante.")).toBe(true);

    let t = cmd(started("Dessin dans le dos"), { type: "questResult", success: false });
    t = cmd(cmd(t, { type: "questVote", actor: id(t, 0), choice: "Silence", target: id(t, 2) }), { type: "questVote", actor: id(t, 1), choice: "Silence", target: id(t, 2) });
    t = run(t, { type: "action", actor: id(t, 2), power: "salvateur", targets: [id(t, 4)] });
    t = autoResolve(attack(t, 0, 4), env);
    expect(lives(t, id(t, 4))).toBe(1);
  });

  test("duel : équipes tirées au sort, les gagnants choisissent en secret, un vote en retard à la cloche ne donne rien", () => {
    let s = started("Beer pong");
    const { teams } = currentQuest(s);
    expect([...teams[0], ...teams[1]].sort()).toEqual(s.players.map((p) => p.id).sort());
    expect(texts(s)).toMatch(/Équipe A : .*Équipe B : /);
    s = cmd(s, { type: "questResult", team: 0 });
    const [first] = teams[0];
    expect(questTask(s, first)).toMatchObject({ kind: "team" });
    s = cmd(s, { type: "questVote", actor: first, target: id(s, 4) });
    expect(currentQuest(s).reward).toBeNull();
    s = autoResolve(s, env); // la cloche compte le vote reçu, trop tard pour choisir un bonus
    expect(liveEvents(s).find((e) => e.data?.step === "reward")).toMatchObject({ target: id(s, 4) });
    expect(inbox(s, id(s, 4)).at(-1).detail).toMatch(/pas de bonus/);
    expect(secrets(s)).not.toMatch(/Bonus de la quête/);
  });

  test("duel : l'Œil du village enquête à la manche suivante", () => {
    let s = cmd(started("Beer pong"), { type: "questResult", team: 0 });
    for (const v of currentQuest(s).teams[0]) s = cmd(s, { type: "questVote", actor: v, target: id(s, 4) });
    expect(() => cmd(s, { type: "questBonus", actor: id(s, 4), bonus: "Œil du village", target: id(s, 4) })).toThrow(/autre joueur/);
    s = cmd(s, { type: "questBonus", actor: id(s, 4), bonus: "Œil du village", target: id(s, 0) });
    s = autoResolve(s, env);
    expect(inbox(s, id(s, 4)).some((e) => e.detail === "Œil du village : J0 est LOUP.")).toBe(true);
  });
});

describe("autoDue", () => {
  const bells = [{ id: "b1", label: "A", at: "2026-12-31T20:30:00Z" }, { id: "b2", label: "B", at: "2026-12-31T20:45:00Z" }];
  const at = (t) => Date.parse(`2026-12-31T${t}:00Z`);
  test("vrai seulement en mode sans MJ, cloche passée, partie en cours", () => {
    const s = game(ROLES, { bells });
    expect(autoDue(s, at("20:44"))).toBe(false); // b1 est déjà sonnée au lancement, b2 pas encore
    expect(autoDue(s, at("20:46"))).toBe(true);
    expect(autoDue(mkGame(ROLES, { bells }), at("20:46"))).toBe(false);
    expect(autoDue(run(s, { type: "pause" }), at("20:46"))).toBe(false);
    expect(autoDue(run(s, { type: "conclude", winner: "wolf", notes: "" }), at("20:46"))).toBe(false);
  });
});

describe("correctifs de la revue", () => {
  const lovers = () => {
    let s = game(["Loup simple", "Loup simple", "Cupidon", "Soldat", "Voyante", "Idiot", "Chasseur"]);
    s = run(s, { type: "action", actor: id(s, 2), power: "cupidon", targets: [id(s, 3), id(s, 4)] });
    s = autoResolve(s, env);
    return run(run(s, { type: "record", kind: "loss", target: id(s, 4) }), { type: "record", kind: "loss", target: id(s, 4), cause: "hunter" });
  };

  test("le lien des amoureux ne joue qu'une fois, pas à chaque manche", () => {
    let s = autoResolve(lovers(), env); // manche 2 : l'amoureux meurt, l'autre perd 1 vie
    expect(lives(s, id(s, 3))).toBe(1);
    s = autoResolve(s, env);
    s = autoResolve(s, env);
    expect(lives(s, id(s, 3))).toBe(1);
  });

  test("le lien des amoureux passe même si l'autre a déjà perdu une vie cette manche", () => {
    let s = lovers();
    s = autoResolve(attack(attack(s, 0, 3), 1, 3), env);
    expect(lives(s, id(s, 3))).toBe(0); // attaque + lien
  });

  test("le lien évité par une immunité n'est pas rejoué plus tard", () => {
    let s = lovers();
    s = run(s, { type: "record", kind: "avoided", target: id(s, 3), detail: "Immunité (bonus de quête) : Lien des amoureux" });
    s = autoResolve(s, env);
    expect(lives(s, id(s, 3))).toBe(2);
  });

  test("l'Infect ne convertit pas un joueur éliminé dans la même manche", () => {
    let s = game(["Infect Père des Loups", "Loup simple", "Voyante", "Soldat", "Idiot", "Salvateur"]);
    s = run(s, { type: "record", kind: "loss", target: id(s, 2) });
    s = autoResolve(s, env);
    s = run(run(s, { type: "action", actor: id(s, 1), power: "attaque", targets: [id(s, 2)] }), { type: "action", actor: id(s, 0), power: "infect", targets: [id(s, 2)] });
    s = autoResolve(s, env);
    expect(isActive(s, id(s, 2))).toBe(false);
    expect(player(s, id(s, 2))).toMatchObject({ camp: "village", role: "Voyante" });
    expect(inbox(s, id(s, 2))).toHaveLength(0);
  });

  test("l'Enfant sauvage déjà éliminé ne devient pas loup", () => {
    let s = game(["Loup simple", "Loup simple", "Enfant sauvage", "Soldat", "Voyante", "Idiot"]);
    s = run(s, { type: "action", actor: id(s, 2), power: "modele", targets: [id(s, 3)] });
    s = run(run(s, { type: "record", kind: "loss", target: id(s, 2) }), { type: "record", kind: "loss", target: id(s, 2), cause: "hunter" });
    s = autoResolve(attack(attack(s, 0, 3), 1, 3), env);
    s = autoResolve(attack(attack(s, 0, 3), 1, 3), env);
    expect(player(s, id(s, 2)).camp).toBe("village");
  });

  test("conseil final : exactement la moitié des vies perdues, les loups gagnent, avec le bon texte", () => {
    let s = game();
    s = run(run(s, { type: "record", kind: "loss", target: id(s, 0) }), { type: "record", kind: "loss", target: id(s, 1) });
    while (!s.conclusion.winner) s = autoResolve(s, env);
    expect(s.conclusion).toMatchObject({ winner: "wolf", notes: "Les loups n'ont pas perdu plus de la moitié de leurs vies : victoire des loups." });
  });

  test("cloche sonnée en retard : les suivantes glissent du même retard", () => {
    const bells = ["19:00", "19:30", "19:50", "20:10", "20:20"].map((t, i) => ({ id: "b" + i, label: "C" + i, at: `2026-12-31T${t}:00Z` }));
    const s = autoResolve(game(ROLES, { bells }), { ...env, now: () => "2026-12-31T20:30:30Z" }); // b1 (19:30) sonne avec 1 h de retard
    const at = (st, k) => Date.parse(st.config.bells[k].at);
    expect(at(s, 2) - Date.parse(bells[2].at)).toBeGreaterThanOrEqual(60 * 60000);
    expect(at(s, 3) - at(s, 2)).toBe(20 * 60000); // la durée prévue des manches est gardée
    expect(at(s, 1)).toBe(Date.parse(bells[1].at)); // la cloche déjà sonnée ne bouge pas
  });

  test("cloche à l'heure : rien ne bouge", () => {
    const bells = ["20:00", "20:30", "20:50", "21:10", "21:20"].map((t, i) => ({ id: "b" + i, label: "C" + i, at: `2026-12-31T${t}:00Z` }));
    const s = autoResolve(game(ROLES, { bells }), { ...env, now: () => "2026-12-31T20:30:30Z" }); // 30 s de retard : sous le seuil
    expect(s.config.bells.map((b) => b.at)).toEqual(bells.map((b) => b.at));
  });

  test("autoSkip : la manche passe sans effet et la partie continue, jusqu'à la fin", () => {
    let s = attack(attack(game(), 0, 4), 1, 4);
    s = autoSkip(s, env);
    expect(lives(s, id(s, 4))).toBe(2); // aucune attaque appliquée
    expect(s.phase).toBe("2");
    expect(s.control.resolving).toBe(false);
    while (!s.conclusion.winner) s = autoSkip(s, env);
    expect(texts(s)).toContain("la résolution a échoué");
  });

  test("sans MJ, un scénario dont tous les loups dépendent d'un humain n'est pas jouable", () => {
    expect(needsGmToPlay(["Loup dormant", "Loup dormant", "Voyante"])).toBe(true);
    expect(needsGmToPlay(["Loup simple", "Loup dormant", "Voyante"])).toBe(false);
    expect(needsGmToPlay(["Joueur de flûte", "Voyante"])).toBe(false);
    const list = parseScenarios(readFileSync(new URL("../../public/scenarios.md", import.meta.url), "utf8"));
    expect(list.filter((sc) => needsGmToPlay(sc.roles)).map((sc) => sc.num)).toEqual(["18"]);
  });
});
