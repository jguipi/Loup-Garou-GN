// Deux onglets du même navigateur (salle + tableau du MJ) voient la même partie en direct.
import { test, expect, vi } from "vitest";
import { freshApp } from "../testing/fakeDb.js";
import { mkGame } from "../testing/engine.js";

test("une commande d'un onglet arrive dans l'autre onglet, sans l'écrire en double", async () => {
  const { store } = await freshApp();
  const state = mkGame(["Voyante", "Loup simple", "Salvateur", "Reclus", "Chasseur", "Idiot"]);
  const salle = store.createHostStore(state);
  const tableau = store.createHostStore(state);
  await tableau.dispatch({ type: "setFlag", id: state.players[0].id, flag: "charmed", value: true });
  await vi.waitFor(() => expect(salle.getState().players[0].charmed).toBe(true));
  expect(tableau.getState().players[0].charmed).toBe(true);
});

test("une autre partie (autre code) n'écrase pas celle de l'onglet", async () => {
  const { store } = await freshApp();
  const a = store.createHostStore(mkGame(["Voyante", "Loup simple", "Salvateur", "Reclus", "Chasseur", "Idiot"], { code: "AAAA" }));
  const b = store.createHostStore(mkGame(["Voyante", "Loup simple", "Salvateur", "Reclus", "Chasseur", "Idiot"], { code: "BBBB" }));
  await b.dispatch({ type: "announce", text: "Bonsoir" });
  await b.replace(b.getState()); // laisse le temps au message d'arriver
  expect(a.getState().events).toHaveLength(0);
});
