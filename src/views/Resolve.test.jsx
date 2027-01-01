// @vitest-environment jsdom
// Résolution d'une manche (onglet du tableau du MJ) : corrections, indice de fin, victoires solitaires.
import { describe, test, expect, afterEach, vi } from "vitest";
import { screen, within, cleanup, waitFor } from "@testing-library/react";
import { hashSecret } from "../game/crypto.js";
import { mountView, openGm, a11yViolations, GM_PASSWORD } from "../testing/mjHarness.jsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const VILLAGE = ["Voyante", "Reclus", "Salvateur", "Chasseur", "Sorcière", "Soldat", "Empathe"];
const NAMES = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay", "Gus", "Hugo"];
const ROLES = [...VILLAGE, "Bouffon"]; // scénario 21 : aucun loup

// Partie sans loup. `cast` : ce qui se passe après la création.
const game = (cast = (s) => s) => async (engine) => {
  const base = engine.newState({ code: "ABCD", gm: await hashSecret(GM_PASSWORD), bells: [], players: NAMES.map((name, i) => ({ name, role: ROLES[i] })) });
  return cast(base, engine);
};
const id = (s, name) => s.players.find((p) => p.name === name).id;

// Chaque joueur nommé perd une vie par le vote dans la manche 1, puis une autre dans la manche 2 : il est éliminé.
function eliminateByVote(s, engine, names) {
  const lose = (st) => names.reduce((x, n) => engine.apply(x, { type: "record", kind: "loss", target: id(x, n), cause: "vote" }), st);
  let st = lose(s);
  st = engine.apply(engine.apply(st, { type: "ring" }), { type: "openManche", phase: "2" });
  return lose(st);
}
const mount = (cast) => mountView(() => import("./Gm.jsx"), { state: game(cast) });

describe("corrections dans la résolution", () => {
  test("le plus voté perd 1 vie, et Annuler rend la vie", async () => {
    const { user } = await mount((s, e) => {
      s = e.apply(s, { type: "vote", actor: id(s, "Ana"), target: id(s, "Cléo") });
      return e.apply(s, { type: "vote", actor: id(s, "Bob"), target: id(s, "Cléo") });
    });
    await openGm(user, "Résolution");
    expect(screen.getByText(/Cléo :/).textContent).toMatch(/2 bulletins/);
    await user.click(screen.getByRole("button", { name: "Le plus voté perd 1 vie" }));
    const results = screen.getByRole("heading", { name: "Résultat de la manche" }).nextElementSibling;
    const line = await within(results).findByText(/−1 vie : Cléo/);
    await user.click(within(line.closest("li")).getByRole("button", { name: "Annuler" }));
    await within(results).findByText("Rien d'appliqué.");
  });

  test("Évitée… demande la raison et la garde au résultat", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("Soldat");
    const { user } = await mount((s, e) => e.apply(s, { type: "vote", actor: id(s, "Ana"), target: id(s, "Cléo") }));
    await openGm(user, "Résolution");
    await user.click(screen.getByRole("button", { name: "Évitée…" }));
    await screen.findByText(/Évitée : Cléo · Soldat/);
  });

  test("égalité : le MJ choisit qui perd une vie", async () => {
    const { user } = await mount((s, e) => {
      s = e.apply(s, { type: "vote", actor: id(s, "Ana"), target: id(s, "Cléo") });
      return e.apply(s, { type: "vote", actor: id(s, "Bob"), target: id(s, "Dan") });
    });
    await openGm(user, "Résolution");
    expect(screen.getByText(/Égalité/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Dan perd 1 vie" }));
    await screen.findByText(/−1 vie : Dan/);
  });

  test("un refus des règles s'affiche en français", async () => {
    const { user } = await mount((s, e) => {
      s = e.apply(s, { type: "vote", actor: id(s, "Ana"), target: id(s, "Cléo") });
      return e.apply(s, { type: "record", kind: "loss", target: id(s, "Cléo"), cause: "vote" });
    });
    await openGm(user, "Résolution");
    await user.click(screen.getByRole("button", { name: "Le plus voté perd 1 vie" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Une seule vie perdue par manche/);
  });
});

describe("indice de fin et victoires solitaires", () => {
  test("partie sans loup : l'indice apparaît au 3e innocent éliminé par le vote, pas avant", async () => {
    const two = await mount((s, e) => eliminateByVote(s, e, ["Ana", "Bob"]));
    await openGm(two.user, "Résolution");
    expect(screen.queryByText(/Indice de fin/)).toBeNull();
    cleanup();
    const three = await mount((s, e) => eliminateByVote(s, e, ["Ana", "Bob", "Cléo"]));
    await openGm(three.user, "Résolution");
    expect(screen.getByText(/Indice de fin : 3 innocents éliminés par le vote : le village a perdu/)).toBeTruthy();
  });

  test("le Bouffon éliminé par le vote annonce sa victoire, et le cocher est gardé", async () => {
    const { user, app } = await mount((s, e) => eliminateByVote(s, e, ["Hugo"]));
    await openGm(user, "Résolution");
    expect(screen.getByText(/Victoire solitaire : Hugo \(Bouffon\) a été éliminé\(e\) par le vote : il gagne\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Fin de partie" }));
    const box = screen.getByRole("checkbox", { name: /Hugo \(Bouffon\)/ });
    expect(box.checked).toBe(false);
    await user.click(box);
    await waitFor(async () => expect((await app.store.loadSavedGame()).conclusion.solos).toEqual([(await app.store.loadSavedGame()).players.find((p) => p.name === "Hugo").id]));
    // Revenir sur l'onglet garde la case cochée.
    await user.click(screen.getByRole("button", { name: "Résolution" }));
    await user.click(screen.getByRole("button", { name: "Fin de partie" }));
    expect(screen.getByRole("checkbox", { name: /Hugo \(Bouffon\)/ }).checked).toBe(true);
  });

  test("sans rôle solitaire, l'onglet Fin le dit", async () => {
    const { user } = await mountView(() => import("./Gm.jsx"), { state: async (engine) => engine.newState({ code: "ABCD", gm: await hashSecret(GM_PASSWORD), bells: [], players: NAMES.slice(0, 6).map((name, i) => ({ name, role: ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur", "Ivrogne"][i] })) }) });
    await openGm(user, "Fin de partie");
    expect(screen.getByText("Aucun rôle solitaire dans cette partie.")).toBeTruthy();
  });
});

test("la résolution passe la vérification d'accessibilité, avec des votes et un indice", async () => {
  const { user, container } = await mount((s, e) => {
    s = eliminateByVote(s, e, ["Ana", "Bob", "Cléo", "Hugo"]);
    return e.apply(s, { type: "vote", actor: id(s, "Dan"), target: id(s, "Eve") });
  });
  await openGm(user, "Résolution");
  expect(await a11yViolations(container)).toEqual([]);
});
