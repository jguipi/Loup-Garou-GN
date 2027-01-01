// Ticket 07 : sauvegarde, base locale, chargement d'anciennes sauvegardes, cryptographie, nettoyage.
import { test, assert, beforeEach } from "vitest";
import { freshApp, settled, stubBrowserStorage } from "../testing/fakeDb.js";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const roles = ["Voyante", "Salvateur", "Reclus", "Cupidon", "Loup simple", "Loup simple"];
const newGame = (engine) => engine.newState({ code: "ABCD", gm: {}, bells: [], players: roles.map((r, i) => ({ name: "J" + i, role: r })) }, env);
const file = (contents) => ({ text: async () => (typeof contents === "string" ? contents : JSON.stringify(contents)) });

// Sauvegardes d'exemple écrites à la main (version 2). Ne pas les régénérer avec newState :
// elles représentent ce qu'un navigateur a vraiment stocké avant l'ajout de certains champs.
const oldPlayer = (id, name, role, camp) => ({ id, name, role, camp, notes: "", pin: null });
const oldV2 = () => ({ // sans noVote, charmed, fakeSymbol, mission, brouillard, symbol, confessionSeconds, solos
  version: 2,
  config: { code: "OLD1", gm: {}, bells: [], ballots: 2, confessionLimit: 2, started: "2026-01-01T20:00:00.000Z" },
  phase: "2",
  control: { voteOpen: true, actionsOpen: true, confessionalOpen: true, resolving: false, pausedAt: null },
  rung: [],
  players: [oldPlayer("a", "Alice", "Voyante", "village"), oldPlayer("b", "Bob", "Loup simple", "wolf"), oldPlayer("c", "Carl", "Reclus", "village")],
  events: [{ id: "e1", kind: "vote", actor: "a", target: "b", weight: 1, phase: "2", time: "20:10" }],
  conclusion: { winner: "", notes: "" },
});
const recentV2 = () => ({ // tous les champs actuels
  ...oldV2(),
  config: { ...oldV2().config, confessionSeconds: 15, symbol: "🌙" },
  control: { ...oldV2().control, brouillard: 0 },
  players: oldV2().players.map((p) => ({ ...p, mission: "", noVote: false, charmed: false, fakeSymbol: false })),
  conclusion: { winner: "", notes: "", solos: [] },
});

beforeEach(() => stubBrowserStorage());

// ---------- base locale ----------

test("base locale : l'état et les clips se sauvegardent et se relisent", async () => {
  const { db } = await freshApp();
  await db.kvPut("game", { a: 1 });
  assert.deepStrictEqual(await db.kvGet("game"), { a: 1 });
  assert.strictEqual(await db.kvGet("absent"), undefined);
  await db.kvDelete("game");
  assert.strictEqual(await db.kvGet("game"), undefined);

  await db.putClip({ id: "Ana/c1.webm", folderName: "Ana", fileName: "c1.webm", bytes: new Uint8Array([1, 2, 3]) });
  await db.putClip({ id: "Bob/c2.webm", folderName: "Bob", fileName: "c2.webm", bytes: new Uint8Array([4]) });
  assert.deepStrictEqual([...(await db.getClipRecord("Ana/c1.webm")).bytes], [1, 2, 3]);
  assert.strictEqual((await db.allClipRecords()).length, 2);
  await db.deleteClip("Ana/c1.webm");
  assert.strictEqual(await db.getClipRecord("Ana/c1.webm"), undefined);
  await db.clearClipStore();
  assert.deepStrictEqual(await db.allClipRecords(), []);
});

test("une partie se recharge après un redémarrage, avec ses commandes", async () => {
  const first = await freshApp();
  const state = newGame(first.engine);
  const store = first.store.createHostStore(state);
  const [a, b] = state.players;
  await store.dispatch({ type: "vote", actor: a.id, target: b.id });
  await settled(store);

  const second = await freshApp({ keep: true }); // redémarrage : modules neufs, mêmes données
  const saved = await second.store.loadSavedGame();
  assert.strictEqual(saved.config.code, "ABCD");
  assert.strictEqual(saved.events.length, 1);
  const reloaded = second.store.createHostStore(saved);
  assert.deepStrictEqual(second.engine.tally(reloaded.getState()), [[b.id, 1]]);
  await reloaded.dispatch({ type: "vote", actor: a.id, target: b.id });
  assert.strictEqual(second.engine.ballotsLeft(reloaded.getState(), a.id), 0);
});

test("aucune partie sauvegardée : loadSavedGame rend null", async () => {
  const { store } = await freshApp();
  assert.strictEqual(await store.loadSavedGame(), null);
  assert.strictEqual(await store.loadReplica(), null);
});

test("une commande refusée ne change pas la sauvegarde", async () => {
  const app = await freshApp();
  const state = newGame(app.engine);
  const store = app.store.createHostStore(state);
  await settled(store);
  await store.dispatch({ type: "vote", actor: "fantome", target: state.players[0].id }).then(() => assert.fail("doit refuser"), (e) => assert.ok(e instanceof app.engine.GameError));
  assert.strictEqual((await app.store.loadSavedGame()).events.length, 0);
});

test("la copie du MJ distant se sauvegarde et se relit", async () => {
  const app = await freshApp();
  const remote = app.store.createRemoteStore(() => true);
  remote.receive(newGame(app.engine));
  await new Promise((r) => setTimeout(r, 20));
  const second = await freshApp({ keep: true });
  const replica = await second.store.loadReplica();
  assert.strictEqual(replica.state.config.code, "ABCD");
  assert.ok(replica.savedAt);
});

// ---------- anciennes sauvegardes (version 2) ----------

for (const [nom, make] of [["ancienne (sans les champs ajoutés plus tard)", oldV2], ["récente (tous les champs)", recentV2]]) {
  test(`sauvegarde version 2 ${nom} : se recharge par le stockage local`, async () => {
    const first = await freshApp();
    await first.db.kvPut("game", make());
    const second = await freshApp({ keep: true });
    const saved = await second.store.loadSavedGame();
    await assertPlayable(second.engine, second.store.createHostStore(saved));
  });

  test(`sauvegarde version 2 ${nom} : se recharge par le fichier`, async () => {
    const { backup, engine, store } = await freshApp();
    const saved = await backup.readBackup(file(JSON.stringify(make(), null, 2)));
    await assertPlayable(engine, store.createHostStore(saved));
  });
}

// Lectures et commandes qu'une vieille partie doit encore supporter.
async function assertPlayable(engine, host) {
  const s = host.getState();
  assert.strictEqual(s.version, 2);
  assert.strictEqual(engine.lives(s, "a"), 2);
  assert.strictEqual(engine.tally(s, "2").length, 1);
  assert.deepStrictEqual(engine.publicView(s).players.map((p) => p.name), ["Alice", "Bob", "Carl"]);
  assert.doesNotThrow(() => { engine.winHint(s); engine.soloHints(s); engine.soloNames(s); engine.resolveView(s); engine.availablePowers(s, "a"); });
  await host.dispatch({ type: "conclude", winner: "village", notes: "", solos: [] });
  await host.dispatch({ type: "setFlag", id: "a", flag: "charmed", value: true });
  await host.dispatch({ type: "record", kind: "loss", target: "c", cause: "vote" });
  assert.strictEqual(engine.lives(host.getState(), "c"), 1);
}

// ---------- fichier corrompu ----------

test("fichier de sauvegarde corrompu : refusé avec un message en français", async () => {
  const { backup } = await freshApp();
  const refuse = (contents) => backup.readBackup(file(contents)).then(() => assert.fail("doit refuser"), (e) => assert.strictEqual(e.message, "Ce fichier n'est pas une sauvegarde de partie."));
  await refuse("{pas du json");
  await refuse("");
  await refuse("null");
  await refuse("[]");
  await refuse({ ...recentV2(), version: 1 });
  await refuse({ ...recentV2(), version: 3 });
  await refuse({ ...recentV2(), players: "x" });
  await refuse({ ...recentV2(), events: undefined });
  await refuse({ ...recentV2(), config: {} });
  await refuse({ ...recentV2(), config: undefined });
});

// ---------- cryptographie ----------

test("PIN et mot de passe : bon, mauvais et vide", async () => {
  const { hashSecret, verifySecret } = await import("./crypto.js");
  const stored = await hashSecret("1234");
  assert.ok(stored.salt && stored.hash);
  assert.ok(!stored.hash.includes("1234"));
  assert.strictEqual(await verifySecret("1234", stored), true);
  assert.strictEqual(await verifySecret(1234, stored), true); // un PIN saisi en nombre
  assert.strictEqual(await verifySecret("4321", stored), false);
  assert.strictEqual(await verifySecret("", stored), false);
  assert.strictEqual(await verifySecret("1234", null), false); // pas de PIN choisi
  assert.strictEqual(await verifySecret("1234", {}), false);

  const emptyStored = await hashSecret("");
  assert.strictEqual(await verifySecret("", emptyStored), true);
  assert.strictEqual(await verifySecret("1234", emptyStored), false);
});

test("deux hachages du même secret n'ont pas le même sel, un sel fixe est stable", async () => {
  const { hashSecret } = await import("./crypto.js");
  const [a, b] = [await hashSecret("mot de passe"), await hashSecret("mot de passe")];
  assert.notStrictEqual(a.salt, b.salt);
  assert.notStrictEqual(a.hash, b.hash);
  assert.deepStrictEqual(await hashSecret("mot de passe", a.salt), a);
});

// ---------- nettoyage des vidéos ----------

const clip = (folderName, fileName) => ({ folderName, fileName });

test("nettoyage : les vidéos jamais exportées sont repérées", async () => {
  const { cleanup, db } = await freshApp();
  const clips = [clip("Ana", "1.webm"), clip("Bob", "2.webm"), clip("Ana", "3.webm")];
  assert.strictEqual(cleanup.unexportedClips(clips, null).length, 3); // aucun export encore
  assert.strictEqual(await cleanup.loadLastExport(), undefined);

  await cleanup.recordExport([clips[0], clips[1]]);
  const last = await cleanup.loadLastExport();
  assert.deepStrictEqual(last.ids, ["Ana/1.webm", "Bob/2.webm"]);
  assert.ok(last.at);
  assert.deepStrictEqual(cleanup.unexportedClips(clips, last), [clips[2]]);
  assert.deepStrictEqual(cleanup.unexportedClips([], last), []);

  await cleanup.recordExport(clips);
  assert.deepStrictEqual(cleanup.unexportedClips(clips, await cleanup.loadLastExport()), []);
  // un export d'un clip gardé par le même nom de dossier mais un autre fichier ne compte pas
  assert.strictEqual(cleanup.unexportedClips([clip("Ana", "9.webm")], last).length, 1);
  assert.ok(db);
});

test("nettoyage : effacer les vidéos garde la partie, tout effacer vide tout", async () => {
  const { cleanup, db } = await freshApp();
  await db.kvPut("game", { x: 1 });
  await db.kvPut("replica", { x: 2 });
  await db.kvPut("replica-at", "hier");
  await cleanup.recordExport([clip("Ana", "1.webm")]);
  await db.putClip({ id: "Ana/1.webm", folderName: "Ana", fileName: "1.webm" });
  localStorage.setItem("screen-code", "ABCD");
  localStorage.setItem("confessionnal-names", "[]");
  localStorage.setItem("autre", "reste");
  sessionStorage.setItem("pin", "1");

  await cleanup.wipeVideos();
  assert.deepStrictEqual(await db.allClipRecords(), []);
  assert.deepStrictEqual(await db.kvGet("game"), { x: 1 });

  await db.putClip({ id: "Ana/1.webm", folderName: "Ana", fileName: "1.webm" });
  await cleanup.wipeEverything();
  assert.deepStrictEqual(await db.allClipRecords(), []);
  for (const key of ["game", "replica", "replica-at", "last-export"]) assert.strictEqual(await db.kvGet(key), undefined, key);
  assert.strictEqual(localStorage.getItem("screen-code"), null);
  assert.strictEqual(localStorage.getItem("confessionnal-names"), null);
  assert.strictEqual(localStorage.getItem("autre"), "reste");
  assert.strictEqual(sessionStorage.getItem("pin"), null);
});
