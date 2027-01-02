// @vitest-environment jsdom
// Écran du joueur : rôle caché, charme, refus des règles en français, fermeture après inactivité.
import React, { useState } from "react";
import { test, describe, expect, vi, afterEach } from "vitest";
import { screen, cleanup, fireEvent, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible, PLAYERS } from "../testing/views.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

// L'écran du joueur `name`, posé sur le vrai store. Quand il se referme, on affiche "Écran fermé".
const player = (name, opts) => mountView(async () => {
  const { useSession } = await import("../session.jsx");
  const { useGame } = await import("../game/store.js");
  const Player = (await import("./Player.jsx")).default;
  return {
    default() {
      const { host } = useSession();
      const state = useGame(host);
      const [closed, setClosed] = useState(false);
      if (closed) return <p>Écran fermé</p>;
      return <Player store={host} state={state} id={state.players.find((p) => p.name === name).id} onExit={() => setClosed(true)} />;
    },
  };
}, opts);
const idOf = (host, name) => host.getState().players.find((p) => p.name === name).id;
const loseBothLives = async (host, id) => { for (let i = 0; i < 2; i++) await host.dispatch({ type: "record", kind: "loss", target: id, cause: "hunter" }); };
const tab = (user, name) => user.click(screen.getByRole("button", { name }));

describe("rôle caché", () => {
  test("le rôle reste caché jusqu'au clic, puis se recache en changeant d'onglet", async () => {
    const user = userEvent.setup();
    await player("Alice");
    expect(screen.getByText("Personne ne doit regarder ton écran.")).toBeTruthy();
    expect(screen.queryByText("Voyante")).toBeNull();
    expect(screen.queryByText("TON RÔLE SECRET")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.getByRole("heading", { name: "Voyante" })).toBeTruthy();
    expect(screen.getByText(/Ton camp :/).textContent).toContain("Village");

    await tab(user, "Voter");
    await tab(user, "Ma carte");
    expect(screen.queryByRole("heading", { name: "Voyante" })).toBeNull();
    expect(screen.getByRole("button", { name: /Découvrir mon rôle/ })).toBeTruthy();
  });

  test("un loup voit son camp et le symbole de meute", async () => {
    const user = userEvent.setup();
    await player("Eve", { config: { symbol: "🌙" } });
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.getByText(/Ton camp :/).textContent).toContain("Loups");
    expect(screen.getByText(/Symbole de meute/).textContent).toContain("🌙");
  });

  test("un loup peut changer un symbole impossible à faire, une seule fois, et l'autre loup reçoit le nouveau", async () => {
    const user = userEvent.setup();
    const { host } = await player("Eve", { config: { symbol: "Geste : se gratter le coude droit en terminant une phrase." } });
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    await user.click(screen.getByRole("button", { name: "Ce symbole est impossible à faire" }));
    await user.click(screen.getByRole("button", { name: "Garder" })); // on peut renoncer
    await user.click(screen.getByRole("button", { name: "Ce symbole est impossible à faire" }));
    await user.click(screen.getByRole("button", { name: "Changer le symbole" }));
    const now = host.getState().config.symbol;
    expect(now).not.toContain("coude droit");
    expect(screen.getByText(/Symbole de meute/).textContent).toContain(now);
    expect(screen.getByText(/déjà été changé/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ce symbole est impossible à faire" })).toBeNull();
    const felix = host.getState().players.find((p) => p.name === "Félix");
    expect((await import("../game/engine.js")).inbox(host.getState(), felix.id).some((e) => e.detail.includes(now))).toBe(true);
  });

  test("le village n'a pas de bouton de changement, ni de symbole", async () => {
    const user = userEvent.setup();
    await player("Alice", { config: { symbol: "🌙" } });
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.queryByRole("button", { name: /impossible à faire/ })).toBeNull();
  });

  test("le papier de meute explique ce que veut dire un nom touché, et rappelle le dernier envoi", async () => {
    const user = userEvent.setup();
    await player("Eve");
    await tab(user, "Mon pouvoir");
    expect(screen.getByText(/Toucher un nom veut dire « je pense que c'est un loup »/)).toBeTruthy();
    expect(screen.getByText(/Tu ne perds jamais de vie à cause du papier/)).toBeTruthy();
    const paper = within(screen.getByText(/Papier de meute/).closest("fieldset"));
    await user.click(paper.getByRole("button", { name: "Alice" }));
    expect(screen.getByText(/Choisis : Alice \(1\/3\)/)).toBeTruthy();
    await user.click(paper.getByRole("button", { name: "Envoyer le papier" }));
    expect(await screen.findByText(/Ton dernier papier envoyé : Alice/)).toBeTruthy();
  });

  test("le Loup dormant voit une carte de Voyante, sans camp de loups ni symbole", async () => {
    const user = userEvent.setup();
    await player("Eve", { config: { symbol: "🌙" }, players: PLAYERS.map((p) => (p.name === "Eve" ? { ...p, role: "Loup dormant" } : p)) });
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.getByRole("heading", { name: "Voyante" })).toBeTruthy();
    expect(screen.queryByText(/Loup dormant/)).toBeNull();
    expect(screen.getByText(/Ton camp :/).textContent).not.toContain("Loups");
    expect(screen.queryByText(/Symbole de meute/)).toBeNull();
  });

  test("un rôle solitaire est annoncé comme solitaire", async () => {
    const user = userEvent.setup();
    await player("Alice", { players: PLAYERS.map((p) => (p.name === "Alice" ? { ...p, role: "Pyromane" } : p)) });
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.getByText(/Ton camp :/).textContent).toContain("Solitaire");
  });
});

describe("amoureux", () => {
  const cupid = (host, targets) => host.dispatch({ type: "action", actor: idOf(host, "Dana"), power: "cupidon", targets: targets.map((n) => idOf(host, n)) });

  test("un amoureux voit l'autre en grand, puis une bannière qui reste", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    expect(screen.queryByText(/Amoureux\(se\)/)).toBeNull();
    await cupid(host, ["Alice", "Bob"]);
    const overlay = await screen.findByRole("alertdialog", { name: "Tu es amoureux(se)" });
    expect(within(overlay).getAllByText(/Bob/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/Amoureux\(se\) de Bob/)).toBeTruthy();
  });

  test("le partenaire éliminé : bannière brisée ; soi-même éliminé : plus rien", async () => {
    const { host } = await player("Alice");
    await cupid(host, ["Alice", "Bob"]);
    await loseBothLives(host, idOf(host, "Bob"));
    expect(await screen.findByText(/Amoureux\(se\) de Bob \(éliminé\(e\)\)/)).toBeTruthy();
    await loseBothLives(host, idOf(host, "Alice"));
    await act(async () => {});
    expect(screen.queryByText(/Amoureux\(se\)/)).toBeNull();
    expect(screen.queryByRole("alertdialog", { name: "Tu es amoureux(se)" })).toBeNull();
    expect(screen.getByRole("alertdialog", { name: "Tu es un fantôme" })).toBeTruthy();
  });

  test("un joueur qui n'est pas désigné ne voit rien", async () => {
    const { host } = await player("Carl");
    await cupid(host, ["Alice", "Bob"]);
    await act(async () => {});
    expect(screen.queryByText(/Amoureux\(se\)/)).toBeNull();
  });
});

describe("charme", () => {
  test("un joueur charmé et actif voit la note et la bannière, puis peut fermer l'avis", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    expect(screen.queryByText(/sous le charme/)).toBeNull();
    await host.dispatch({ type: "setFlag", id: idOf(host, "Alice"), flag: "charmed", value: true });

    const overlay = await screen.findByRole("alertdialog", { name: "Tu es charmé(e)" });
    expect(within(overlay).getByText("DO")).toBeTruthy(); // la 1re note, pour le 1er joueur
    expect(screen.getByText(/sous le charme de la flûte/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/sous le charme de la flûte/)).toBeTruthy(); // la bannière reste
  });

  test("charmé puis éliminé : ni note ni bannière, et le joueur est un fantôme", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    const id = idOf(host, "Alice");
    await host.dispatch({ type: "setFlag", id, flag: "charmed", value: true });
    expect(await screen.findByRole("alertdialog")).toBeTruthy();

    await loseBothLives(host, id);
    await act(async () => {});
    expect(screen.queryByRole("alertdialog", { name: "Tu es charmé(e)" })).toBeNull();
    expect(screen.queryByText(/sous le charme/)).toBeNull();
    await user.click(within(screen.getByRole("alertdialog", { name: "Tu es un fantôme" })).getByRole("button", { name: "Compris" }));
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    expect(screen.getByText(/Tu es un fantôme\./)).toBeTruthy();
  });

  test("un joueur déjà éliminé puis charmé ne voit rien", async () => {
    const { host } = await player("Alice");
    const id = idOf(host, "Alice");
    await loseBothLives(host, id);
    await host.dispatch({ type: "setFlag", id, flag: "charmed", value: true });
    await act(async () => {});
    expect(screen.queryByText(/sous le charme/)).toBeNull();
  });
});

describe("refus des règles", () => {
  test("un vote refusé affiche le message en français", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    await host.dispatch({ type: "setFlag", id: idOf(host, "Alice"), flag: "noVote", value: true });
    await tab(user, "Voter");
    await user.click(screen.getByRole("button", { name: "Voter Bob" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Tu as perdu ton droit de vote.");
    expect(screen.queryByText(/Tes votes/)).toBeNull();
  });

  test("un vote accepté montre le bulletin dépensé", async () => {
    const user = userEvent.setup();
    await player("Alice");
    await tab(user, "Voter");
    expect(screen.getByText(/Bulletins restants/).textContent).toContain("2");
    await user.click(screen.getByRole("button", { name: "Voter Bob" }));
    expect(await screen.findByText("Tes votes : Bob")).toBeTruthy();
    expect(screen.getByText(/Bulletins restants/).textContent).toContain("1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("le vote fermé désactive les boutons", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    await host.dispatch({ type: "control", patch: { voteOpen: false } });
    await tab(user, "Voter");
    expect(screen.getByText("Le vote est fermé.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voter Bob" }).disabled).toBe(true);
  });

  test("un pouvoir refusé affiche le message en français", async () => {
    const user = userEvent.setup();
    const { host } = await player("Bob"); // Salvateur
    const bob = () => screen.getByRole("group", { name: /Protéger un joueur/ });
    await tab(user, "Mon pouvoir");
    await user.click(within(bob()).getByRole("button", { name: "Carl" }));
    await user.click(within(bob()).getByRole("button", { name: "Envoyer au MJ" }));
    expect(await screen.findByText("Envoyé au MJ.")).toBeTruthy();

    await host.dispatch({ type: "ring" });
    await host.dispatch({ type: "openManche", phase: "2" });
    await user.click(within(bob()).getByRole("button", { name: "Carl" }));
    await user.click(within(bob()).getByRole("button", { name: "Envoyer au MJ" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Pas deux manches de suite sur la même personne.");
  });

  test("un pouvoir hors fenêtre est grisé avec sa raison", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    await host.dispatch({ type: "control", patch: { actionsOpen: false } });
    await tab(user, "Mon pouvoir");
    expect(screen.getByText("Les actions sont fermées.")).toBeTruthy();
    expect(screen.getByRole("group", { name: /Sonder un joueur/ }).disabled).toBe(true);
  });

  test("une rumeur se dépose sans nom d'auteur", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    await tab(user, "Rumeur");
    expect(screen.getByRole("button", { name: "Déposer dans la boîte" }).disabled).toBe(true);
    await user.type(screen.getByRole("textbox"), "Je pense que Eve est un loup.");
    await user.click(screen.getByRole("button", { name: "Déposer dans la boîte" }));
    expect(await screen.findByText("Rumeur déposée. Personne ne sait qui l'a écrite.")).toBeTruthy();
    expect(JSON.stringify(host.getState().events.filter((e) => e.kind === "rumor"))).not.toContain(idOf(host, "Alice"));
  });
});

describe("fantôme", () => {
  test("à la mort : une fenêtre dit ce qu'il peut et ne peut plus faire, puis un bandeau reste", async () => {
    const user = userEvent.setup();
    const { host } = await player("Bob");
    await loseBothLives(host, idOf(host, "Bob"));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Tu es un fantôme" }));
    expect(dialog.getByText("Voter.")).toBeTruthy();
    expect(dialog.getByText("Enregistrer des confessions (onglet Confession).")).toBeTruthy();
    expect(dialog.getByText(/mission de fantôme/)).toBeTruthy(); // avec un MJ
    await user.click(dialog.getByRole("button", { name: "Compris" }));
    await tab(user, "Rumeur");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/Fantôme · tu ne votes plus/)).toBeTruthy();
    expect(screen.getByText(/ne révèle ni ton rôle/)).toBeTruthy();
  });

  test("onglets Voter et Mon pouvoir : explications au lieu de boutons grisés", async () => {
    const user = userEvent.setup();
    const { host } = await player("Bob");
    await loseBothLives(host, idOf(host, "Bob"));
    await user.click(await screen.findByRole("button", { name: "Compris" }));
    await tab(user, "Voter");
    expect(screen.getByText(/tu ne votes plus\. Tu peux encore parler/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Voter / })).toBeNull();
    await tab(user, "Mon pouvoir");
    expect(screen.getByText(/ton pouvoir de rôle est éteint\./)).toBeTruthy();
    expect(screen.queryByRole("group", { name: /Protéger un joueur/ })).toBeNull();
  });

  test("le Chasseur éliminé garde son tir, signalé comme exception", async () => {
    const user = userEvent.setup();
    const { host } = await player("Bob", { players: PLAYERS.map((p) => (p.name === "Bob" ? { ...p, role: "Chasseur" } : p)) });
    await loseBothLives(host, idOf(host, "Bob"));
    expect(within(await screen.findByRole("alertdialog")).getByText(/Exception pour ton rôle : Tir du Chasseur/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Compris" }));
    await tab(user, "Mon pouvoir");
    expect(screen.getByText(/éteint, sauf ce qui suit/)).toBeTruthy();
    expect(screen.getByRole("group", { name: /Tir du Chasseur/ }).disabled).toBe(false);
  });

  test("sans MJ : pas de mission de fantôme", async () => {
    const { host } = await player("Bob", { config: { auto: true } });
    await loseBothLives(host, idOf(host, "Bob"));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Tu es un fantôme" }));
    expect(dialog.queryByText(/mission/)).toBeNull();
  });
});

describe("quête sans MJ", () => {
  test("quête échouée : un loup choisit en secret l'avantage et sa cible", async () => {
    const user = userEvent.setup();
    const quests = [{ name: "Dessin dans le dos", kind: "coopérative", duration: "5 minutes", howNoGm: "Un mot." }];
    const { host } = await player("Eve", { config: { auto: true, quests } });
    await act(async () => {
      for (const cmd of [{ type: "ring" }, { type: "proposeQuest", names: ["Dessin dans le dos"] }, { type: "openManche", phase: "2" },
        { type: "pickQuest", name: "Dessin dans le dos" }, { type: "questResult", success: false }]) await host.dispatch(cmd);
    });
    await tab(user, "Mon pouvoir");
    const form = within(screen.getByRole("group", { name: "🐺 Avantage des loups" }));
    expect(form.getByRole("button", { name: "Valider" }).disabled).toBe(true);
    await user.click(form.getByRole("button", { name: "Mouchard" }));
    expect(form.queryByRole("button", { name: "Eve" })).toBeNull();
    await user.click(form.getByRole("button", { name: "Alice" }));
    await user.click(form.getByRole("button", { name: "Valider" }));
    expect(host.getState().events.find((e) => e.data?.step === "vote")).toMatchObject({ actor: idOf(host, "Eve"), target: idOf(host, "Alice"), data: { choice: "Mouchard" } });
  });
});

describe("inactivité", () => {
  test("l'écran se referme après 15 secondes sans toucher, mais un geste relance le délai", async () => {
    await player("Alice");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.pointerDown(window); // les délais repartent avec l'horloge simulée
    await act(() => vi.advanceTimersByTimeAsync(14000));
    fireEvent.pointerDown(window);
    await act(() => vi.advanceTimersByTimeAsync(14000));
    expect(screen.queryByText("Écran fermé")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByText("Écran fermé")).toBeTruthy();
    expect(screen.queryByText("Alice")).toBeNull();
  });

  test("l'onglet Confession laisse 2 minutes", async () => {
    const user = userEvent.setup();
    const { host } = await player("Alice");
    await host.dispatch({ type: "control", patch: { confessionalOpen: false } });
    await tab(user, "Confession");
    expect(screen.getByText(/Le confessionnal est fermé/)).toBeTruthy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.pointerDown(window);
    await act(() => vi.advanceTimersByTimeAsync(100000));
    expect(screen.queryByText("Écran fermé")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(21000));
    expect(screen.getByText("Écran fermé")).toBeTruthy();
  });

  test("l'écran se referme quand l'onglet du navigateur est caché", async () => {
    await player("Alice");
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(screen.getByText("Écran fermé")).toBeTruthy();
    vi.restoreAllMocks();
  });

  test("le bouton Quitter cache l'écran", async () => {
    const user = userEvent.setup();
    await player("Alice");
    await user.click(screen.getByRole("button", { name: "Quitter (cache ton écran)" }));
    expect(screen.getByText("Écran fermé")).toBeTruthy();
  });
});

describe("accessibilité", () => {
  test("chaque onglet passe la vérification automatique", async () => {
    const user = userEvent.setup();
    const { container, host } = await player("Alice");
    await host.dispatch({ type: "control", patch: { confessionalOpen: false } });
    await assertAccessible(container);
    await user.click(screen.getByRole("button", { name: /Découvrir mon rôle/ }));
    await assertAccessible(container);
    for (const name of ["Voter", "Mon pouvoir", "Rumeur", "Messages", "Confession"]) {
      await tab(user, name);
      await assertAccessible(container);
    }
  });

  test("l'avis de charme et le vote refusé passent la vérification", async () => {
    const user = userEvent.setup();
    const { container, host } = await player("Alice");
    await host.dispatch({ type: "setFlag", id: idOf(host, "Alice"), flag: "charmed", value: true });
    await screen.findByRole("alertdialog");
    await assertAccessible(container);
    await user.click(screen.getByRole("button", { name: "Compris" }));
    await host.dispatch({ type: "setFlag", id: idOf(host, "Alice"), flag: "noVote", value: true });
    await tab(user, "Voter");
    await user.click(screen.getByRole("button", { name: "Voter Bob" }));
    await screen.findByRole("alert");
    await assertAccessible(container);
  });
});
