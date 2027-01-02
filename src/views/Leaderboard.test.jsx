// @vitest-environment jsdom
// Page Classement : ouverte à tous, elle montre les totaux des parties terminées et se met à jour à la fin d'une partie.
import { test, expect, vi, afterEach } from "vitest";
import { screen, cleanup, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(cleanup);

const mount = (prepare) => mountView(() => import("./Leaderboard.jsx"), { prepare });

test("sans partie terminée, le dit", async () => {
  await mount();
  expect(await screen.findByText("Aucune partie terminée pour l'instant.")).toBeTruthy();
});

test("après une partie : victoires, défaites, fois loup, rôles, et mise à jour en direct à la fin d'une autre", async () => {
  let lb;
  const { container, app } = await mount(async (seed) => {
    lb = await import("../game/leaderboard.js");
    await seed.dispatch({ type: "conclude", winner: "wolf", notes: "", solos: [] });
    await seed.dispatch({ type: "endGame", message: "Les loups gagnent" });
    await lb.syncGame(seed.getState());
  });
  const row = (await screen.findByRole("rowheader", { name: "Alice" })).closest("tr");
  expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["3", "1", "0", "1", "0 %", "0", "Voyante ×1"]); // rang (derrière les 2 loups gagnants), parties, V, D, %, loup, rôles
  expect(screen.getByText(/1 partie terminée/)).toBeTruthy();
  expect(screen.getByRole("list", { name: "Victoires par joueur" })).toBeTruthy();
  expect(screen.getByRole("figure", { name: "Issue des parties" }).textContent).toContain("Loups 1");

  // Un clic sur un joueur ouvre ses statistiques : rôles joués, camp au départ, dernières parties.
  await userEvent.setup().click(within(row).getByRole("button", { name: "Alice" }));
  const detail = await screen.findByRole("dialog", { name: "Statistiques de Alice" });
  expect(within(detail).getByRole("list", { name: "Rôles joués" }).textContent).toContain("Voyante");
  expect(within(detail).getByRole("list", { name: "Dernières parties" }).textContent).toBe("D"); // une défaite
  await assertAccessible(container);
  await userEvent.setup().keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();

  // Une 2e partie se termine plus tard : la page se met à jour sans rechargement.
  const second = app.engine.newState({ code: "ZZZZ", gm: {}, bells: [], players: [{ name: "Alice", role: "Loup simple" }, { name: "Zoé", role: "Voyante" }] });
  const done = app.engine.apply(app.engine.apply(second, { type: "conclude", winner: "wolf", notes: "", solos: [] }), { type: "endGame", message: "" });
  await act(async () => { await lb.syncGame(done); });
  expect(await screen.findByText(/2 parties terminées/)).toBeTruthy();
  expect(screen.getByRole("rowheader", { name: "Zoé" })).toBeTruthy();
});

test("tableaux de bord : rôles et pouvoirs, puis scénarios", async () => {
  const user = userEvent.setup();
  const { container } = await mountView(() => import("./Leaderboard.jsx"), { config: { scenario: "8. Brouillard" }, prepare: async (seed) => {
    const lb = await import("../game/leaderboard.js");
    const id = (name) => seed.getState().players.find((p) => p.name === name).id;
    await seed.dispatch({ type: "action", actor: id("Bob"), power: "salvateur", targets: [id("Alice")] });
    await seed.dispatch({ type: "vote", actor: id("Alice"), target: id("Eve") });
    await seed.dispatch({ type: "conclude", winner: "village", notes: "", solos: [] });
    await seed.dispatch({ type: "endGame", message: "" });
    await lb.syncGame(seed.getState());
  } });
  await user.click(await screen.findByRole("button", { name: "Rôles et pouvoirs" }));
  expect(screen.getByRole("list", { name: "Pouvoirs joués" }).textContent).toContain("Salvateur : Protéger un joueur");
  expect(screen.getByRole("list", { name: "Bulletins sur un loup" }).textContent).toContain("Alice");
  expect(screen.getByRole("table", { name: "Rôles par joueur" })).toBeTruthy();
  expect(screen.getAllByText(/Pas encore de données/).length).toBeGreaterThan(0); // pas de tir, pas de blocage dans cette partie
  await assertAccessible(container);
  await user.click(screen.getByRole("button", { name: "Scénarios" }));
  const card = screen.getByRole("region", { name: "8. Brouillard" });
  expect(card.textContent).toContain("1 partie");
  expect(card.textContent).toContain("Alice ×1");
  await assertAccessible(container);
});

test("faits marquants : l'onglet n'existe que si une partie en a", async () => {
  const user = userEvent.setup();
  const { container } = await mount(async () => {
    const lb = await import("../game/leaderboard.js");
    const game = { id: "x-1", date: "2026-12-31T21:30:00.000Z", result: "flute", scenario: "12. Sans voyante", highlights: ["Gab a protégé Karima."],
      players: [{ name: "Gab", role: "Salvateur", wolf: false, won: false }] };
    await lb.importRecords({ text: async () => lb.exportFile([game]) });
  });
  await user.click(await screen.findByRole("button", { name: "Faits marquants" }));
  expect(screen.getByText("Gab a protégé Karima.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: /12\. Sans voyante/ })).toBeTruthy();
  await assertAccessible(container);
});

test("exporter : copie le contenu du classement", async () => {
  const user = userEvent.setup();
  const write = vi.fn().mockResolvedValue();
  await mount(async () => {
    const lb = await import("../game/leaderboard.js");
    const game = { id: "x-2", date: "2026-12-31T21:30:00.000Z", result: "wolf", players: [{ name: "Gab", role: "Salvateur", wolf: false, won: false }] };
    await lb.importRecords({ text: async () => lb.exportFile([game]) });
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
  await user.click(await screen.findByRole("button", { name: /Copier le contenu/ }));
  expect(write).toHaveBeenCalledOnce();
  expect(JSON.parse(write.mock.calls[0][0]).games.some((g) => g.id === "x-2")).toBe(true);
  expect((await screen.findByRole("status")).textContent).toBe("Copié.");
});

test("réseau lent : un écran de chargement, puis le classement sans attendre le fichier publié", async () => {
  try {
    await mount(() => { const real = fetch; vi.stubGlobal("fetch", (url) => (String(url).endsWith("classement.json") ? new Promise(() => {}) : real(url))); }); // le fichier publié n'arrive jamais
    expect(await screen.findByText("Chargement du classement…")).toBeTruthy();
    expect(screen.queryByText("Aucune partie terminée pour l'instant.")).toBeNull(); // pas de « vide » trompeur tant que ça charge
  } finally { vi.unstubAllGlobals(); }
});
