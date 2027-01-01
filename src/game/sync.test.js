// Liaison hôte / MJ à distance / écran de la maison, sur un faux PeerJS en mémoire.
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { freshApp } from "../testing/fakeDb.js";
import { resetFakePeers } from "../testing/fakePeer.js";
import { mkGame } from "../testing/engine.js";

vi.mock("peerjs", async () => ({ default: (await import("../testing/fakePeer.js")).FakePeer }));

const env = { now: () => "2026-12-31T20:30:00.000Z", id: (() => { let n = 0; return () => "p" + n++; })(), rng: () => 0.5 };
const ROLES = ["Voyante", "Salvateur", "Reclus", "Loup simple"];
const until = (fn) => vi.waitFor(fn, { timeout: 2000, interval: 5 });

let app, sync, hostStore, host, clients;

async function start({ code = "ABCD", password = "secret" } = {}) {
  app = await freshApp();
  sync = await import("./sync.js");
  const gm = await (await import("./crypto.js")).hashSecret(password);
  const state = mkGame(ROLES, { code, gm, env });
  hostStore = app.store.createHostStore(state);
  host = sync.startHost(hostStore);
  await until(() => expect(host.status.get()).toBe("en ligne"));
  return state;
}
const track = (c) => (clients.push(c), c);

beforeEach(() => { resetFakePeers(); clients = []; });
afterEach(() => { clients.forEach((c) => c.stop()); host?.stop(); });

describe("authentification du MJ distant", () => {
  test("un bon mot de passe ouvre l'accès et envoie l'état", async () => {
    const state = await start();
    const gm = track(sync.connectGm({ code: "abcd", password: "secret" }));
    await until(() => expect(gm.status.get()).toBe("en ligne"));
    expect(gm.store.getState().players.map((p) => p.name)).toEqual(state.players.map((p) => p.name));
  });

  test("un mauvais mot de passe est refusé, sans état", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ABCD", password: "faux" }));
    await until(() => expect(gm.status.get()).toBe("mot de passe refusé"));
    expect(gm.store.getState()).toBe(null);
  });

  test("un code inconnu donne « partie introuvable »", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ZZZZ", password: "secret" }));
    await until(() => expect(gm.status.get()).toBe("partie introuvable"));
  });
});

describe("commandes du MJ distant", () => {
  test("une Correction du MJ est appliquée sur l'hôte et revient dans la copie", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ABCD", password: "secret" }));
    await until(() => expect(gm.status.get()).toBe("en ligne"));
    const target = hostStore.getState().players[1].id;
    await gm.store.dispatch({ type: "record", kind: "loss", target });
    const { lives } = app.engine;
    expect(lives(hostStore.getState(), target)).toBe(1);
    await until(() => expect(lives(gm.store.getState(), target)).toBe(1));
  });

  test("une règle refusée par l'hôte revient en erreur côté MJ, l'état ne bouge pas", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ABCD", password: "secret" }));
    await until(() => expect(gm.status.get()).toBe("en ligne"));
    const before = hostStore.getState();
    await expect(gm.store.dispatch({ type: "void", ref: "inconnu" })).rejects.toBeInstanceOf(app.engine.GameError);
    expect(hostStore.getState()).toBe(before);
  });

  test.each([
    ["vote", (s) => ({ type: "vote", actor: s.players[0].id, target: s.players[1].id })],
    ["action", (s) => ({ type: "action", actor: s.players[0].id, power: "voyante", targets: [s.players[1].id] })],
  ])("un(e) %s de joueur envoyé par le MJ est refusé", async (_n, make) => {
    await start();
    const gm = track(sync.connectGm({ code: "ABCD", password: "secret" }));
    await until(() => expect(gm.status.get()).toBe("en ligne"));
    const before = hostStore.getState();
    await expect(gm.store.dispatch(make(before))).rejects.toThrow("Commande réservée aux joueurs.");
    expect(hostStore.getState()).toBe(before);
  });

  test("sans connexion, la commande échoue tout de suite", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ZZZZ", password: "secret" }));
    await expect(gm.store.dispatch({ type: "record", kind: "loss", target: "x" })).rejects.toThrow("Pas de connexion");
  });

  test("un client qui n'a pas envoyé le bon mot de passe ne peut rien commander", async () => {
    await start();
    const gm = track(sync.connectGm({ code: "ABCD", password: "faux" }));
    await until(() => expect(gm.status.get()).toBe("mot de passe refusé"));
    // connexion brute, sans auth : l'hôte ignore la commande
    const Peer = (await import("peerjs")).default;
    const peer = new Peer();
    await new Promise((r) => peer.on("open", r));
    const conn = peer.connect("lgn-abcd", { reliable: true });
    await new Promise((r) => conn.on("open", r));
    const before = hostStore.getState();
    // Les messages d'une connexion sont traités dans l'ordre : quand l'état répond à l'auth, la commande précédente est déjà passée.
    const answered = new Promise((r) => conn.on("data", (msg) => msg.type === "state" && r()));
    conn.send({ type: "cmd", id: "1", cmd: { type: "record", kind: "loss", target: before.players[0].id } });
    conn.send({ type: "auth", password: "secret" });
    await answered;
    expect(hostStore.getState()).toBe(before);
    peer.destroy();
  });
});

describe("écran de la maison", () => {
  test("reçoit la vue publique, sans secret, et suit les changements", async () => {
    await start();
    const screen = track(sync.connectScreen({ code: "ABCD" }));
    await until(() => expect(screen.status.get()).toBe("en ligne"));
    const view = screen.store.getState();
    expect(view).toEqual(JSON.parse(JSON.stringify(app.engine.publicView(hostStore.getState()))));
    const text = JSON.stringify(view);
    for (const secret of ["Voyante", "Salvateur", "Loup simple", "ABCD", "pin"]) expect(text).not.toContain(secret);
    await hostStore.dispatch({ type: "record", kind: "loss", target: hostStore.getState().players[0].id });
    await until(() => expect(screen.store.getState()).toEqual(JSON.parse(JSON.stringify(app.engine.publicView(hostStore.getState())))));
  });

  test("n'envoie rien : une commande brute d'un écran n'a aucun effet", async () => {
    await start();
    const Peer = (await import("peerjs")).default;
    const peer = new Peer();
    await new Promise((r) => peer.on("open", r));
    const conn = peer.connect("lgn-abcd", { reliable: true, metadata: { role: "screen" } });
    await new Promise((r) => conn.on("open", r));
    const before = hostStore.getState();
    conn.send({ type: "auth", password: "secret" });
    conn.send({ type: "cmd", id: "1", cmd: { type: "record", kind: "loss", target: before.players[0].id } });
    await new Promise((r) => setTimeout(r, 30)); // attente-negative: l'hôte ne répond rien, on laisse passer la livraison
    expect(hostStore.getState()).toBe(before);
    peer.destroy();
  });
});

describe("cycle de vie de l'hôte", () => {
  test("stop() libère l'identifiant : une nouvelle partie peut le reprendre", async () => {
    await start();
    host.stop();
    const again = sync.startHost(hostStore);
    await until(() => expect(again.status.get()).toBe("en ligne"));
    host = again;
  });
});
