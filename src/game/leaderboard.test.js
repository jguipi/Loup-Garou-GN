// Classement à long terme : une ligne par partie terminée, totaux recalculés, jamais de doublon.
import { test, expect, describe } from "vitest";
import { freshApp } from "../testing/fakeDb.js";
import { byRole, mkGame, run } from "../testing/engine.js";
import { exportFile, gameRecord, history, insights, mergeRecords, parseExport, powerLabel, resultShares, standings } from "./leaderboard.js";

const ROLES = ["Voyante", "Salvateur", "Loup simple", "Loup simple", "Bouffon"];
const finish = (s, winner, extra = {}) => run(run(s, { type: "conclude", winner, notes: "", solos: [], ...extra }), { type: "endGame", message: "Bravo" });
const game = (code = "AAAA", names = ["Ana", "Bob", "Cléo", "Dan", "Eve"]) => {
  const s = mkGame(ROLES, { code });
  return { ...s, players: s.players.map((p, i) => ({ ...p, name: names[i] })) };
};
const won = (rec) => Object.fromEntries(rec.players.map((p) => [p.name, p.won]));

describe("gameRecord", () => {
  test("rien tant que la partie n'est pas terminée, ni si elle est interrompue", () => {
    const s = game();
    expect(gameRecord(s)).toBeNull();
    expect(gameRecord(run(s, { type: "conclude", winner: "village", notes: "", solos: [] }))).toBeNull();
    expect(gameRecord(finish(s, "unknown"))).toBeNull();
  });

  test("victoire du village : le village gagne, les loups et les solitaires perdent", () => {
    expect(won(gameRecord(finish(game(), "village")))).toEqual({ Ana: true, Bob: true, Cléo: false, Dan: false, Eve: false });
  });

  test("victoire des loups, et victoire solitaire qui s'ajoute", () => {
    const s = game();
    expect(won(gameRecord(finish(s, "wolf", { solos: [byRole(s, "Bouffon")] })))).toEqual({ Ana: false, Bob: false, Cléo: true, Dan: true, Eve: true });
  });

  test("le rôle et le camp comptés sont ceux du départ, pas ceux de la fin", () => {
    let s = game();
    s = run(run(s, { type: "setRole", id: byRole(s, "Voyante"), role: "Loup simple" }), { type: "setCamp", id: byRole(s, "Voyante"), camp: "wolf" });
    const ana = gameRecord(finish(s, "wolf")).players.find((p) => p.name === "Ana");
    expect(ana).toMatchObject({ role: "Voyante", wolf: false, won: true }); // gagne avec les loups, mais n'était pas loup au départ
  });
});

describe("standings", () => {
  const rec = (id, result, players) => ({ id, date: id, result, players });
  test("additionne les parties d'un même joueur (nom sans majuscules ni espaces en trop), classe par victoires", () => {
    const list = standings([
      rec("1", "village", [{ name: "Ana", role: "Voyante", wolf: false, won: true }, { name: "Bob", role: "Loup simple", wolf: true, won: false }]),
      rec("2", "wolf", [{ name: " ana ", role: "Loup simple", wolf: true, won: true }, { name: "Bob", role: "Loup simple", wolf: true, won: true }]),
      rec("3", "village", [{ name: "Ana", role: "Voyante", wolf: false, won: true }, { name: "Bob", role: "Voyante", wolf: false, won: true }]),
    ]);
    expect(list.map((s) => s.name)).toEqual(["Ana", "Bob"]);
    expect(list[0]).toMatchObject({ games: 3, wins: 3, losses: 0, wolf: 1, roles: { Voyante: { games: 2, wins: 2 }, "Loup simple": { games: 1, wins: 1 } } });
    expect(list[1]).toMatchObject({ games: 3, wins: 2, losses: 1, wolf: 2 });
  });
});

describe("syncGame", () => {
  test("écrit la partie une fois, la remplace si le résultat change, l'enlève si elle est rouverte", async () => {
    await freshApp();
    const lb = await import("./leaderboard.js");
    const { run: exec } = await import("../testing/engine.js");
    const s = finish(game(), "village");
    await lb.syncGame(s); await lb.syncGame(s);
    expect((await lb.loadRecords()).map((g) => g.result)).toEqual(["village"]);
    await lb.syncGame(exec(s, { type: "conclude", winner: "wolf", notes: "", solos: [] }));
    expect((await lb.loadRecords()).map((g) => g.result)).toEqual(["wolf"]);
    await lb.syncGame(exec(s, { type: "reopenGame" }));
    expect(await lb.loadRecords()).toEqual([]);
  });

  test("garde les parties d'après : une autre partie s'ajoute", async () => {
    await freshApp();
    const lb = await import("./leaderboard.js");
    await lb.syncGame(finish(game("AAAA"), "village"));
    await lb.syncGame(finish(game("BBBB"), "wolf"));
    expect((await lb.loadRecords()).length).toBe(2);
  });
});

describe("fichier classement.json", () => {
  const g = (id, date, result = "village") => ({ id, date, result, players: [{ name: "Ana", role: "Voyante", wolf: false, won: true }] });
  test("l'export se relit, un fichier qui n'est pas un classement est refusé", () => {
    expect(parseExport(exportFile([g("1", "2026-01-01")]))).toEqual([g("1", "2026-01-01")]);
    for (const bad of ["pas du json", "{}", '{"version":2,"games":[]}', '{"version":1,"games":[{"id":"1"}]}']) expect(() => parseExport(bad), bad).toThrow("Ce fichier n'est pas un classement.");
  });

  test("la fusion garde chaque partie une fois (la dernière version gagne), triée par date, et rejouée elle ne change rien", () => {
    const base = [g("2", "2026-02-01"), g("1", "2026-01-01")];
    const merged = mergeRecords(base, [g("2", "2026-02-01", "wolf"), g("3", "2026-03-01")]);
    expect(merged.map((x) => [x.id, x.result])).toEqual([["1", "village"], ["2", "wolf"], ["3", "village"]]);
    expect(mergeRecords(merged, merged)).toEqual(merged);
  });
});

describe("données des graphiques", () => {
  const p = (name, won) => ({ name, role: "Voyante", wolf: false, won });
  const records = [
    { id: "1", date: "2026-01-01", result: "village", players: [p("Ana", true), p("Bob", false)] },
    { id: "2", date: "2026-01-02", result: "wolf", players: [p(" ana", false)] },
    { id: "3", date: "2026-01-03", result: "flute", players: [p("Bob", true)] },
  ];
  test("l'historique d'un joueur suit les parties dans l'ordre, sans tenir compte des majuscules ni des espaces", () => {
    expect(history(records, "ANA").map((g) => [g.id, g.won])).toEqual([["1", true], ["2", false]]);
  });
  test("l'issue des parties range Loup blanc et flûte dans « solitaire »", () => {
    expect(resultShares(records)).toEqual({ village: 1, wolf: 1, solo: 1 });
  });
});

describe("ce que la partie a fait", () => {
  const played = () => {
    let s = mkGame(["Loup empoisonneur", "Loup simple", "Chasseur", "Voyante", "Salvateur", "Sorcière"], { code: "ZZZZ" });
    s = { ...s, config: { ...s.config, scenario: "12. Sans voyante" } };
    const id = (role) => byRole(s, role);
    s = run(s, { type: "action", actor: id("Loup empoisonneur"), power: "bloque", targets: [id("Voyante")] });
    s = run(s, { type: "vote", actor: id("Voyante"), target: id("Loup simple") }); // le village vise un loup
    s = run(s, { type: "vote", actor: id("Voyante"), target: id("Sorcière") });   // puis un innocent
    s = run(s, { type: "vote", actor: id("Loup simple"), target: id("Salvateur") }); // le vote d'un loup ne compte pas
    for (let i = 0; i < 2; i++) s = run(s, { type: "record", kind: "loss", target: id("Chasseur"), cause: "hunter" });
    s = run(s, { type: "action", actor: id("Chasseur"), power: "tir", targets: [id("Loup simple")] });
    return { rec: gameRecord(finish(s, "village")), who: (role) => gameRecord(finish(s, "village")).players.find((p) => p.role === role) };
  };

  test("le scénario, les pouvoirs joués, les tirs, les votes du village, les blocages subis et la survie", () => {
    const { rec, who } = played();
    expect(rec.scenario).toBe("12. Sans voyante");
    expect(who("Loup empoisonneur")).toMatchObject({ powers: { bloque: 1 }, survived: true });
    expect(who("Chasseur")).toMatchObject({ powers: { tir: 1 }, shots: { total: 1, wolves: 1 }, survived: false });
    expect(who("Voyante")).toMatchObject({ votes: { total: 2, wolves: 1 }, blocked: 1 });
    expect(who("Loup simple").votes).toBeUndefined();
    expect(who("Salvateur").powers).toBeUndefined(); // rien à zéro dans le fichier
  });

  test("les totaux par joueur et les tableaux de bord s'en servent, les vieilles lignes comptent quand même", () => {
    const old = { id: "old", date: "2020-01-01", result: "wolf", players: [{ name: "Vieux", role: "Loup simple", wolf: true, won: true }] };
    const { rec } = played();
    const list = standings([old, rec]);
    const hunter = list.find((s) => s.roles.Chasseur);
    expect(hunter).toMatchObject({ shots: { total: 1, wolves: 1 }, tracked: 1, survived: 0 });
    expect(list.find((s) => s.name === "Vieux")).toMatchObject({ games: 1, tracked: 0 });
    const { powerUse, scenarios, roles } = insights([old, rec]);
    expect(powerUse.find((u) => u.power === "bloque")).toMatchObject({ role: "Loup empoisonneur", count: 1 });
    expect(scenarios.map((x) => [x.name, x.games])).toEqual([["12. Sans voyante", 1], ["Non renseigné", 1]]);
    expect(scenarios[0].results).toEqual({ village: 1, wolf: 0, solo: 0 });
    expect(roles.find((r) => r.role === "Chasseur")).toMatchObject({ games: 1, wins: 1 });
    expect(powerLabel("bloque")).toBe("Bloquer un pouvoir");
  });
});

test("publishUrl : issue GitHub avec la partie dans un bloc json, ou null si trop long", async () => {
  const { publishUrl } = await import("./leaderboard.js");
  const game = { id: "T-1", date: "2027-01-01T20:00:00.000Z", result: "wolf", players: [{ name: "Gab", role: "Salvateur", wolf: false, won: false }] };
  const url = new URL(publishUrl(game));
  expect(url.pathname).toBe("/jguipi/Loup-Garou-GN/issues/new");
  expect(url.searchParams.get("title")).toBe("Classement : T-1");
  const json = url.searchParams.get("body").match(/```json\n([\s\S]*?)\n```/)[1];
  expect(JSON.parse(json)).toEqual({ version: 1, games: [game] });
  expect(publishUrl({ ...game, players: Array.from({ length: 400 }, (_, i) => ({ name: `Joueur ${i}`, role: "Voyante", wolf: false, won: false })) })).toBeNull();
});
