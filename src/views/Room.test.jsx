// @vitest-environment jsdom
// Salle de jeu : choix du nom, PIN (première connexion, erreurs, blocage). On teste ce qui s'affiche.
import { test, describe, expect, vi, afterEach } from "vitest";
import { screen, cleanup, fireEvent, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";
import { hashSecret } from "../game/crypto.js";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const room = (opts) => mountView(() => import("./Room.jsx"), opts);
const withPin = (name, pin) => async (host) => {
  const p = host.getState().players.find((x) => x.name === name);
  await host.dispatch({ type: "setPin", id: p.id, pin: await hashSecret(pin) });
};
async function tap(user, digits) { for (const d of digits) await user.click(screen.getByRole("button", { name: d })); }
// Tape un PIN puis attend la fin de la vérification (les points se vident).
async function attempt(user, digits) { await tap(user, digits); await screen.findByRole("img", { name: "0 chiffres saisis" }); }

describe("partie sans MJ (bêta)", () => {
  test("montre l'avertissement bêta, sans statut du MJ", async () => {
    await room({ config: { auto: true } });
    expect(screen.getByText(/Partie sans MJ \(bêta\)/)).toBeTruthy();
    expect(screen.queryByText(/MJ : /)).toBeNull();
  });

  test("l'ordinateur sonne et résout la cloche passée sans MJ", async () => {
    const bells = ["b1", "b2"].map((id, i) => ({ id, label: `Intervention ${i + 1}`, at: new Date(Date.now() - 60000).toISOString() }));
    const { host } = await room({ config: { auto: true, bells } });
    await waitFor(() => expect(host.getState().phase).toBe("2"), { timeout: 3000 });
    expect(host.getState().control.voteOpen).toBe(true);
    expect(await screen.findByText(/Manche 1 résolue/)).toBeTruthy();
  });

  test("à la fin, annonce le résultat et révèle les rôles", async () => {
    const { host } = await room({ config: { auto: true } });
    expect(screen.queryByText("Qui était qui")).toBeNull();
    await host.dispatch({ type: "conclude", winner: "wolf", notes: "Les loups gagnent.", solos: [] });
    expect(await screen.findByRole("heading", { name: /Victoire des loups/ })).toBeTruthy();
    expect(screen.getByText("Alice : Voyante")).toBeTruthy();
  });

  test("à la fin, les joueurs écrivent le message de victoire et les informations de l'écran", async () => {
    const { host } = await room({ config: { auto: true } });
    const user = userEvent.setup();
    await host.dispatch({ type: "conclude", winner: "village", notes: "Le village gagne.", solos: [] });
    await user.type(await screen.findByLabelText("Message de victoire"), "Bravo le village");
    await user.click(screen.getByRole("button", { name: "Afficher" }));
    await waitFor(() => expect(host.getState().ending).toMatchObject({ message: "Bravo le village", info: "Le village gagne.", reveal: true }));
    expect(screen.getAllByText("Bravo le village").length).toBeGreaterThan(0);
  });

  test("avec un MJ, la fin ne révèle rien toute seule", async () => {
    const { host } = await room();
    await host.dispatch({ type: "conclude", winner: "wolf", notes: "", solos: [] });
    expect(screen.queryByText("Qui était qui")).toBeNull();
    expect(screen.queryByLabelText("Message de victoire")).toBeNull(); // le message de fin est écrit par le MJ
  });

  test("quête : le groupe choisit parmi les 2 propositions, note la réussite et donne le bonus", async () => {
    const quests = [
      { name: "Dessin dans le dos", kind: "coopérative", duration: "5 minutes", howNoGm: "Le premier choisit un mot." },
      { name: "Beer pong", kind: "duel de champions", duration: "5 minutes", howNoGm: "Formez 2 équipes." },
    ];
    const { host, container } = await room({ config: { auto: true, quests } });
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await act(async () => {
      await host.dispatch({ type: "ring" });
      await host.dispatch({ type: "proposeQuest", names: ["Dessin dans le dos", "Beer pong"] });
      await host.dispatch({ type: "openManche", phase: "2" });
    });
    expect(await screen.findByRole("heading", { name: "🎯 Quête 1" })).toBeTruthy();
    await assertAccessible(container);
    await user.click(screen.getAllByRole("button", { name: "Jouer cette quête" })[0]);
    await user.click(await screen.findByRole("button", { name: "✅ Réussie" }));
    await user.click(await screen.findByRole("button", { name: "Bob" }));
    await waitFor(() => expect(host.getState().events.find((e) => e.data?.step === "reward")).toMatchObject({ target: host.getState().players[1].id }));
    expect(await screen.findByText(/Quête terminée/)).toBeTruthy();
  });
});

describe("choix du nom", () => {
  test("liste les joueurs, l'état de la partie et les annonces du village", async () => {
    const { host } = await room();
    expect(screen.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeTruthy();
    for (const name of ["Alice", "Bob", "Carl", "Dana", "Eve", "Félix"]) expect(screen.getByRole("button", { name: new RegExp(name) })).toBeTruthy();
    expect(screen.getByText("Vote ouvert")).toBeTruthy();
    expect(screen.getByText("Confessionnal ouvert")).toBeTruthy();
    expect(screen.getByText("Rien pour l'instant.")).toBeTruthy();
    await host.dispatch({ type: "announce", text: "Le village dort." });
    expect(await screen.findByText(/Le village dort\./)).toBeTruthy();
  });

  test("un joueur éliminé est signalé par un fantôme", async () => {
    const { host } = await room();
    const alice = host.getState().players[0];
    await host.dispatch({ type: "record", kind: "loss", target: alice.id, cause: "hunter" });
    await host.dispatch({ type: "record", kind: "loss", target: alice.id, cause: "hunter" });
    expect((await screen.findByRole("button", { name: /Alice/ })).textContent).toContain("👻");
  });

  test("passe la vérification d'accessibilité", async () => {
    const { container } = await room();
    await assertAccessible(container);
  });
});

describe("PIN", () => {
  test("première connexion : choisir puis confirmer un PIN ouvre l'écran du joueur, et le PIN est redemandé ensuite", async () => {
    const user = userEvent.setup();
    const { container } = await room();
    await user.click(screen.getByRole("button", { name: /Alice/ }));
    expect(screen.getByText(/Première connexion : choisis un PIN à 4 chiffres/)).toBeTruthy();
    await assertAccessible(container);
    await tap(user, "1234");
    expect(await screen.findByText("Confirme ton PIN à 4 chiffres.")).toBeTruthy();
    await tap(user, "1234");
    expect(await screen.findByRole("button", { name: "Quitter (cache ton écran)" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Quitter (cache ton écran)" }));
    await user.click(screen.getByRole("button", { name: /Alice/ }));
    expect(screen.getByText("Tape ton PIN.")).toBeTruthy();
  });

  test("première connexion : deux PIN différents recommencent", async () => {
    const user = userEvent.setup();
    await room();
    await user.click(screen.getByRole("button", { name: /Alice/ }));
    await tap(user, "1234");
    await tap(user, "4321");
    expect(await screen.findByText("Les deux PIN sont différents. Recommence.")).toBeTruthy();
    expect(screen.getByText(/Première connexion/)).toBeTruthy();
  });

  test("bon PIN : ouvre l'écran du joueur", async () => {
    const user = userEvent.setup();
    await room({ prepare: withPin("Bob", "2468") });
    await user.click(screen.getByRole("button", { name: /Bob/ }));
    await tap(user, "2468");
    expect(await screen.findByRole("button", { name: "Ma carte" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Bob/ })).toBeTruthy();
  });

  test("le PIN se tape aussi au clavier : chiffres, Retour arrière, Échap", async () => {
    const user = userEvent.setup();
    await room({ prepare: withPin("Bob", "2468") });
    await user.click(screen.getByRole("button", { name: /Bob/ }));
    await user.keyboard("24");
    expect(screen.getByRole("img", { name: "2 chiffres saisis" })).toBeTruthy();
    await user.keyboard("{Backspace}{Backspace}2468");
    expect(await screen.findByRole("button", { name: "Ma carte" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Quitter (cache ton écran)" }));
    await user.click(screen.getByRole("button", { name: /Bob/ }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeTruthy();
  });

  test("mauvais PIN : message d'erreur, on reste sur le clavier", async () => {
    const user = userEvent.setup();
    await room({ prepare: withPin("Bob", "2468") });
    await user.click(screen.getByRole("button", { name: /Bob/ }));
    await tap(user, "1111");
    expect(await screen.findByText("PIN incorrect.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ma carte" })).toBeNull();
  });

  test("5 erreurs bloquent 30 secondes, même avec le bon PIN", async () => {
    const user = userEvent.setup();
    await room({ prepare: withPin("Bob", "2468") });
    await user.click(screen.getByRole("button", { name: /Bob/ }));
    for (let i = 0; i < 4; i++) await attempt(user, "1111");
    expect(screen.getByRole("status").textContent).toBe("PIN incorrect.");
    await attempt(user, "1111");
    expect(screen.getByRole("status").textContent).toBe("5 erreurs. Bloqué 30 secondes.");
    await tap(user, "2468");
    expect(await screen.findByText("Trop d'essais. Attends un peu.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ma carte" })).toBeNull();
  });

  test("Retour ramène à la liste des noms", async () => {
    const user = userEvent.setup();
    await room();
    await user.click(screen.getByRole("button", { name: /Alice/ }));
    await user.click(screen.getByRole("button", { name: "Retour" }));
    expect(screen.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeTruthy();
  });

  test("le clavier se referme seul après 30 secondes", async () => {
    const user = userEvent.setup({ delay: null });
    await room();
    await user.click(screen.getByRole("button", { name: /Alice/ }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByRole("button", { name: "1" })); // relance le délai
    await act(() => vi.advanceTimersByTimeAsync(30001));
    expect(screen.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeTruthy();
  });
});
