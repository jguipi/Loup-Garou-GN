import { test, assert } from "vitest";
import { KINDS } from "./rules.js";
import { narrate, clock, minutesSince } from "./narrate.js";

const base = { actorName: "Anna", targetName: "Bob", detail: "détail", after: "Geste : x", weight: 1, data: { power: "salvateur" } };

test("chaque type d'événement du moteur a une phrase dédiée, pas le repli générique", () => {
  for (const kind of Object.keys(KINDS)) {
    const text = narrate({ ...base, kind });
    assert.ok(text && !text.includes("undefined"), `${kind} : ${text}`);
    assert.ok(!text.startsWith(`${KINDS[kind]} : `), `${kind} tombe dans le repli : ${text}`);
  }
});

test("phrases clés : vote pondéré, perte de vie avec cause, confession après un vote", () => {
  assert.strictEqual(narrate({ ...base, kind: "vote", weight: 2 }), "Anna vote contre Bob (2 bulletins)");
  assert.strictEqual(narrate({ ...base, kind: "vote" }), "Anna vote contre Bob");
  assert.strictEqual(narrate({ ...base, kind: "loss", detail: "Vote du village" }), "Bob perd une vie (Vote du village)");
  assert.strictEqual(narrate({ ...base, kind: "confession", data: { context: "vote" } }), "Anna enregistre une confession (après son vote)");
  assert.strictEqual(narrate({ ...base, kind: "grant" }), "Bob reçoit une action en plus : Protéger un joueur");
  assert.strictEqual(narrate({ ...base, kind: "rumor" }), "Rumeur anonyme : « détail »");
});

test("clock et minutesSince", () => {
  assert.strictEqual(minutesSince("2026-12-31T20:45:00Z", "2026-12-31T20:30:00Z"), 15);
  assert.match(clock("2026-12-31T20:45:10Z"), /\d+\D+\d+\D+\d+/);
});
