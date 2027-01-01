import { test, assert } from "vitest";
import { apply, newState } from "./engine.js";
import { montageManifest, montageReadme } from "./montage.js";

let n = 0;
const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
const run = (s, cmd) => apply(s, cmd, env);

function game() {
  const roles = ["Voyante", "Bouffon", "Reclus", "Loup simple", "Loup simple"];
  return newState({ code: "ABCD", gm: {}, bells: [], players: roles.map((r, i) => ({ name: "J" + i, role: r })) }, env);
}

test("le manifeste contient le résultat, les victoires solitaires et les notes de fin", () => {
  let s = game();
  const bouffon = s.players.find((p) => p.role === "Bouffon");
  s = run(s, { type: "conclude", winner: "village", notes: "Belle soirée", solos: [bouffon.id] });
  const m = montageManifest(s, []);
  assert.strictEqual(m.result, "Victoire du village");
  assert.deepEqual(m.soloWinners, [bouffon.name]);
  assert.strictEqual(m.finalNotes, "Belle soirée");
  assert.strictEqual(m.players.length, 5);
  assert.match(montageReadme(m), /Termine sur le résultat : Victoire du village/);
});

test("un export sans résultat renseigné reste possible", () => {
  const m = montageManifest(game(), []);
  assert.strictEqual(m.result, "non renseigné");
  assert.deepEqual(m.soloWinners, []);
  assert.deepEqual(m.confessions, []);
  assert.deepEqual(m.freeClips, []);
  assert.match(montageReadme(m), /non renseigné/);
});

test("le manifeste relie la confession à son clip, garde le rôle initial et liste les clips libres", () => {
  let s = game();
  const [a, b] = s.players;
  s = run(s, { type: "confession", actor: a.id, clipId: "J0/clip-1.webm", context: "libre", seconds: 9 });
  s = run(s, { type: "setRole", id: a.id, role: "Loup simple" });
  const clips = [
    { folderName: "J0", fileName: "clip-1.webm", name: "J0" },
    { folderName: "Libre", fileName: "clip-2.webm", name: "Invité", createdAt: 1, meta: { consent: false } },
  ];
  const m = montageManifest(s, clips);
  assert.strictEqual(m.confessions[0].fileFound, true);
  assert.strictEqual(m.confessions[0].roleAtRecording, "Voyante");
  assert.strictEqual(m.confessions[0].roleFinal, "Loup simple");
  assert.strictEqual(m.players.find((p) => p.name === a.name).initialRole, "Voyante");
  assert.strictEqual(m.players.find((p) => p.name === a.name).confessions, 1);
  assert.strictEqual(m.players.find((p) => p.name === b.name).confessions, 0);
  assert.deepEqual(m.freeClips.map((c) => [c.file, c.consentToUse]), [["Libre/clip-2.webm", false]]);
  // clip manquant : la confession reste listée
  assert.strictEqual(montageManifest(s, []).confessions[0].fileFound, false);
});
