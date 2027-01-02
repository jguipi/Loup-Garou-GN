// Partie sans MJ (bêta) : l'app résout la manche à la cloche, dans l'ordre des règles.
import { describe, test, expect } from "vitest";
import { announcements, inbox, isActive, liveEvents, lives, player, publicView } from "./engine.js";
import { autoDue, autoResolve } from "./auto.js";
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
