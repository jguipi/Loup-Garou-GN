// Un test par rôle du catalogue, joué sans MJ (l'app résout la manche à la cloche). Un rôle de plus dans game.md fait échouer le dernier test
// tant qu'il n'a pas le sien. Les rôles qui dépendent d'un humain (NEEDS_GM) prouvent qu'ils n'ont aucun effet et ne bloquent pas la partie.
import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { autoResolve, NEEDS_GM } from "./auto.js";
import { availablePowers, inbox, isActive, isWolf, liveEvents, lives, loverOf, player, soloWins } from "./engine.js";
import { parseRoles, powersOf, roleKey, shownRole } from "./rules.js";
import { env, mkGame, run } from "../testing/engine.js";

const game = (roles) => mkGame(roles, { auto: true });
const id = (s, i) => s.players[i].id;
const act = (s, i, power, targets = [], extra = {}) => run(s, { type: "action", actor: id(s, i), power, targets: targets.map((t) => id(s, t)), ...extra });
const vote = (s, from, to) => run(s, { type: "vote", actor: id(s, from), target: id(s, to) });
const votes = (s, from, to) => from.reduce((acc, f) => vote(acc, f, to), s);
const attack = (s, from, to) => act(s, from, "attaque", [to]);
const resolve = (s, e = env) => autoResolve(s, e);
const L = (s, i) => lives(s, id(s, i));
const mail = (s, i) => inbox(s, id(s, i)).map((e) => e.detail);
const rng = (v) => ({ ...env, rng: () => v });
const untilEnd = (s) => { while (!s.conclusion.winner) s = resolve(s); return s; };
const M = "Maçon"; // joueur sans pouvoir ni particularité

const ROLE_TESTS = {
  // ----- information -----
  Voyante() {
    let s = act(game(["Voyante", "Loup simple", M, M]), 0, "voyante", [1]);
    s = act(resolve(s), 0, "voyante", [2]);
    expect(mail(resolve(s), 0)).toEqual(expect.arrayContaining(["Enquête sur J1 : LOUP", "Enquête sur J2 : PAS LOUP"]));
  },
  Renard() {
    let s = act(game(["Renard", "Loup simple", M, M, M]), 0, "renard", [1, 2, 3]);
    s = act(resolve(s), 0, "renard", [2, 3, 4]);
    expect(mail(resolve(s), 0)).toEqual(expect.arrayContaining(["J1, J2, J3 : au moins un loup", "J2, J3, J4 : aucun loup"]));
  },
  Fossoyeur() {
    let s = votes(game(["Fossoyeur", "Loup simple", M, M, M]), [0, 1, 3], 2);
    s = resolve(votes(resolve(s), [0, 1, 3], 2)); // J2 éliminé à la 2e manche
    expect(isActive(s, id(s, 2))).toBe(false);
    expect(mail(s, 0)).toContain("J2 vient d'être éliminé(e). Son rôle : Maçon.");
  },
  Gitane() {
    let s = game(["Gitane", "Loup simple", M, M, M]);
    s = resolve(votes(resolve(votes(s, [1, 2, 3, 4], 0)), [1, 2, 3, 4], 0));
    expect(isActive(s, id(s, 0))).toBe(false);
    expect(availablePowers(s, id(s, 0)).find((p) => p.key === "gitane").reason).toBe(""); // seulement éliminée
    expect(mail(resolve(act(s, 0, "gitane", [], { text: "Y a-t-il un loup ?" })), 0)).toContain("Il n'y a pas de MJ pour répondre à ta question.");
  },
  Lavandière: () => noEffect("Lavandière"),
  Détective: () => noEffect("Détective"),
  Empathe: () => noEffect("Empathe"),
  "Montreur d'ours": () => noEffect("Montreur d'ours"),

  // ----- protection -----
  Salvateur() {
    let s = game(["Salvateur", "Loup simple", M, M]);
    s = resolve(attack(act(s, 0, "salvateur", [2]), 1, 2));
    expect(L(s, 2)).toBe(2);
    expect(liveEvents(s).some((e) => e.kind === "avoided" && e.detail === "Protégé par le Salvateur")).toBe(true);
    expect(() => act(s, 0, "salvateur", [2])).toThrow(/deux manches de suite/);
    s = resolve(act(s, 0, "salvateur", [0])); // se protéger : une fois
    s = resolve(act(s, 0, "salvateur", [3]));
    expect(() => act(s, 0, "salvateur", [0])).toThrow(/une seule fois/);
  },
  Soldat() {
    let s = resolve(attack(game(["Soldat", "Loup simple", "Loup simple", M, M]), 1, 0));
    expect(L(s, 0)).toBe(2); // la première attaque est ignorée
    s = resolve(attack(s, 1, 0));
    expect(L(s, 0)).toBe(1);
  },
  Maire: () => noEffect("Maire", (s) => {
    // pas de Maire pour départager : l'égalité ne coûte de vie à personne
    const tied = resolve(vote(vote(s, 2, 3), 3, 2));
    expect([L(tied, 2), L(tied, 3)]).toEqual([2, 2]);
  }),

  // ----- action -----
  Sorcière() {
    let s = attack(act(game(["Sorcière", "Loup simple", M, M]), 0, "soin", [2]), 1, 2);
    s = resolve(s);
    expect(L(s, 2)).toBe(2); // attaqué puis soigné
    s = resolve(act(s, 0, "poison", [3]));
    expect(L(s, 3)).toBe(1);
    expect(() => act(s, 0, "soin", [2])).toThrow(/Plus de charge/); // une potion de chaque, pour toute la partie
    expect(() => act(s, 0, "poison", [3])).toThrow(/Plus de charge/);
  },
  Chasseur() {
    let s = game(["Chasseur", "Loup simple", "Loup simple", M, M, M]);
    s = resolve(attack(resolve(attack(s, 1, 0)), 1, 0));
    expect(isActive(s, id(s, 0))).toBe(false);
    expect(mail(s, 0).some((m) => /Tire sur un joueur/.test(m))).toBe(true);
    expect(L(resolve(act(s, 0, "tir", [3])), 3)).toBe(1);
  },
  Corbeau() {
    let s = vote(vote(game(["Corbeau", "Loup simple", M, M, M]), 3, 2), 4, 3);
    expect(L(resolve(s), 3)).toBe(2); // 1 bulletin chacun : égalité
    s = act(s, 0, "corbeau", [3]);
    s = resolve(s);
    expect([L(s, 2), L(s, 3)]).toEqual([2, 1]); // +2 bulletins : J3 est le plus voté
  },
  Cupidon() {
    let s = act(game(["Cupidon", "Loup simple", M, M, M, M]), 0, "cupidon", [2, 3]);
    expect(loverOf(s, id(s, 2)).name).toBe("J3");
    s = resolve(votes(resolve(votes(s, [0, 1, 4, 5], 2)), [0, 1, 4, 5], 2));
    expect([L(s, 2), L(s, 3)]).toEqual([0, 1]); // le partenaire perd 1 vie
    s = untilEnd(s);
    expect(L(s, 3)).toBe(1); // et une seule fois, pas à chaque manche
  },
  Idiot() {
    let s = resolve(votes(game(["Idiot", "Loup simple", M, M, M]), [1, 2], 0));
    expect(L(s, 0)).toBe(2);
    expect(player(s, id(s, 0)).noVote).toBe(true);
    expect(() => vote(s, 0, 1)).toThrow(/droit de vote/);
  },
  "Petite fille"() {
    const s = resolve(act(attack(game(["Petite fille", "Loup simple", M, M]), 1, 2), 0, "espionnage"));
    expect(mail(s, 0)).toContain("Cibles des attaques : J2");
  },
  Maçon() {
    expect(powersOf("Maçon")).toEqual([]);
    expect(roleKey("Maçon")).toBe("Maçons"); // le catalogue dit « Maçons », chaque joueur reçoit « Maçon »
    const s = untilEnd(game([M, M, "Loup simple", "Voyante", "Voyante"]));
    expect(L(s, 0)).toBe(2);
  },

  // ----- confusion -----
  Ivrogne() {
    let s = act(game(["Ivrogne", "Loup simple", M, M]), 0, "voyante", [2]);
    expect(shownRole("Ivrogne")).toBe("Voyante"); // il se croit Voyante
    expect(mail(resolve(s, rng(0.1)), 0)).toContain("Enquête sur J2 : LOUP"); // réponse au hasard, même sur un innocent
    s = act(game(["Ivrogne", "Loup simple", M, M]), 0, "voyante", [1]);
    expect(mail(resolve(s, rng(0.9)), 0)).toContain("Enquête sur J1 : PAS LOUP"); // et même sur un loup
  },
  Reclus() {
    const s = resolve(act(game(["Voyante", "Reclus", "Loup simple", M]), 0, "voyante", [1]));
    expect(mail(s, 0)).toContain("Enquête sur J1 : LOUP");
  },
  Saint: () => noEffect("Saint"),
  Espion() {
    let s = resolve(act(game(["Espion", "Voyante", "Loup simple", M, M]), 0, "espion", [1, 2, 3]));
    expect(mail(s, 0)).toContain("J1 : Voyante ; J2 : Loup simple ; J3 : Maçon");
    // vu par une Voyante, il paraît parfois loup
    const ask = (v) => mail(resolve(act(game(["Espion", "Voyante", "Loup simple", M, M]), 1, "voyante", [0]), rng(v)), 1);
    expect(ask(0.1)).toContain("Enquête sur J0 : LOUP");
    expect(ask(0.9)).toContain("Enquête sur J0 : PAS LOUP");
  },
  "Trouble-fête"() {
    let s = game(["Trouble-fête", "Voyante", "Loup simple", M, M]);
    s = act(act(s, 0, "trouble", [2, 3]), 1, "voyante", [2]);
    s = act(resolve(s), 1, "voyante", [2]); // plus troublé à la manche suivante
    expect(mail(s, 1)).toContain("Enquête sur J2 : PAS LOUP"); // réponse inversée, une manche seulement
    expect(mail(resolve(s), 1)).toContain("Enquête sur J2 : LOUP");
  },
  "Enfant sauvage"() {
    let s = act(game(["Enfant sauvage", "Loup simple", M, M, M, M]), 0, "modele", [2]);
    s = resolve(votes(s, [1, 3, 4], 2));
    expect(player(s, id(s, 0)).camp).toBe("village"); // le modèle vit encore
    s = resolve(votes(s, [1, 3, 4], 2));
    expect(player(s, id(s, 2)).role).toBe(M);
    expect(isActive(s, id(s, 2))).toBe(false);
    expect(player(s, id(s, 0))).toMatchObject({ camp: "wolf", role: "Loup simple" });
    expect(mail(s, 0).some((m) => /converti/.test(m))).toBe(true);
  },
  "Chien-loup"() {
    const s = act(game(["Chien-loup", "Loup simple", M, M]), 0, "camp", [], { choice: "wolf" });
    expect(isWolf(s, id(s, 0))).toBe(true);
    expect(() => act(s, 0, "camp", [], { choice: "village" })).toThrow(/Plus de charge|Déjà utilisé/); // un seul choix
  },

  // ----- solitaires -----
  "Joueur de flûte"() {
    let s = act(game(["Joueur de flûte", "Loup simple", "Loup simple", M, M]), 0, "charme", [1, 2]);
    s = resolve(s);
    expect(s.conclusion.winner).toBe("");
    s = resolve(act(s, 0, "charme", [3, 4]));
    expect(s.conclusion.winner).toBe("flute");
  },
  Bouffon() {
    const s = untilEnd(votes(resolve(votes(game(["Bouffon", "Loup simple", "Loup simple", M, M]), [1, 2, 3], 0)), [1, 2, 3], 0));
    expect(isActive(s, id(s, 0))).toBe(false);
    expect(s.conclusion.solos).toEqual([id(s, 0)]); // éliminé par le vote : il gagne en plus du camp
    const v = resolve(act(game(["Voyante", "Bouffon", "Loup simple", M]), 0, "voyante", [1]));
    expect(mail(v, 0)).toContain("Enquête sur J1 : LOUP"); // il paraît toujours loup
  },
  Pyromane() {
    let s = resolve(act(game(["Pyromane", "Salvateur", "Loup simple", M, M, M]), 0, "marque", [3, 4]));
    s = act(act(s, 0, "embrasement"), 1, "salvateur", [3]);
    s = resolve(s);
    expect([L(s, 3), L(s, 4)]).toEqual([2, 1]); // le marqué protégé est épargné
    expect(() => act(game(["Pyromane", M, M, M, M, M]), 0, "embrasement")).toThrow(/manche 2/); // pas avant la manche 2
  },
  "Tueur masqué"() {
    let s = game(["Tueur masqué", "Loup simple", "Loup simple", M, M, M, M]);
    for (const target of [3, 4, 5]) s = resolve(attack(s, 0, target));
    expect([3, 4, 5].map((i) => L(s, i))).toEqual([1, 1, 1]);
    expect(soloWins(s).map((w) => w.id)).toEqual([id(s, 0)]); // 3 vies perdues par ses attaques
  },
  Prophète() {
    let s = game(["Prophète", "Loup simple", "Loup simple", M, M, M, M]);
    s = resolve(votes(act(s, 0, "prophetie", [3]), [4, 5], 3));
    expect(soloWins(s)).toEqual([]);
    s = resolve(votes(act(s, 0, "prophetie", [4]), [3, 5], 4));
    expect(soloWins(s).map((w) => w.id)).toEqual([id(s, 0)]); // deux votes prédits
  },

  // ----- loups -----
  "Loup simple"() {
    let s = game(["Loup simple", "Loup simple", M, M, M, M, M, M]);
    for (const target of [2, 3, 4]) s = resolve(attack(s, 0, target));
    expect([2, 3, 4].map((i) => L(s, i))).toEqual([1, 1, 1]);
    expect(() => attack(s, 0, 5)).toThrow(/Plus de charge/); // 3 cartes Attaque pour toute la partie
  },
  "Loup dormant"() {
    const s = game(["Loup dormant", M, M]);
    expect(isWolf(s, id(s, 0))).toBe(true); // il compte parmi les loups…
    expect(powersOf("Loup dormant").map((p) => p.key)).toEqual(["voyante"]); // …mais se croit Voyante : aucune attaque
    expect(() => attack(s, 0, 1)).toThrow(/pas le tien/);
    expect(mail(resolve(act(s, 0, "voyante", [1]), rng(0.1)), 0)).toContain("Enquête sur J1 : LOUP"); // réponse au hasard
    expect(NEEDS_GM).toContain("Loup dormant"); // il ne se réveille pas sans MJ
    noEffect("Loup dormant");
  },
  "Loup blanc"() {
    let s = act(game(["Loup blanc", "Loup simple", M, M, M]), 0, "attaque-loup", [1]);
    s = resolve(s);
    expect(L(s, 1)).toBe(1); // il vise son propre camp
    s = resolve(votes(s, [2, 3], 1));
    expect(isActive(s, id(s, 1))).toBe(false);
    expect(s.conclusion.winner).toBe("white"); // dernier loup actif : il gagne seul
  },
  "Infect Père des Loups"() {
    let s = resolve(act(game(["Infect Père des Loups", "Loup simple", "Voyante", M, M, M]), 0, "infect", [2]));
    expect(player(s, id(s, 2))).toMatchObject({ camp: "wolf", role: "Loup simple" });
    expect(mail(s, 2).some((m) => /converti/.test(m))).toBe(true);
    expect(availablePowers(s, id(s, 2)).find((p) => p.key === "attaque").left).toBe(3); // converti : 3 cartes Attaque
    expect(availablePowers(s, id(s, 0)).find((p) => p.key === "attaque").left).toBe(2); // la conversion a pris une carte à l'Infect
  },
  "Loup empoisonneur"() {
    let s = game(["Loup empoisonneur", "Loup simple", "Voyante", M, M, M]);
    s = resolve(attack(act(s, 0, "bloque", [1]), 1, 3)); // loup bloqué : son attaque est sans effet
    expect(L(s, 3)).toBe(2);
    s = resolve(act(act(s, 0, "bloque", [2]), 2, "voyante", [1]));
    expect(mail(s, 2)).toContain("Ton pouvoir a été bloqué cette manche : pas de réponse.");
  },
};

// Un rôle qui dépend d'un humain : aucun pouvoir joué, aucun effet, et la partie va quand même à son terme.
function noEffect(role, more) {
  expect(NEEDS_GM).toContain(role);
  expect(powersOf(role).filter((p) => p.key !== "voyante")).toEqual([]);
  const s = game([role, "Loup simple", M, M, M]);
  more?.(game([role, "Loup simple", M, M, M]));
  const end = untilEnd(s);
  expect(end.conclusion.winner).not.toBe("");
  expect(L(end, 0)).toBe(2); // aucune perte de vie sans attaque ni vote
}

describe("chaque rôle, sans MJ", () => {
  for (const [role, play] of Object.entries(ROLE_TESTS)) test(role, play);

  test("tous les rôles du catalogue ont leur test, et les rôles sans effet sont tous déclarés", () => {
    const catalog = Object.keys(parseRoles(readFileSync(new URL("../../public/game.md", import.meta.url), "utf8"))).map((r) => (r === "Maçons" ? M : r));
    expect(Object.keys(ROLE_TESTS).sort()).toEqual([...catalog].sort());
    for (const role of NEEDS_GM) expect(catalog).toContain(role);
  });
});
