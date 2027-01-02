// @vitest-environment jsdom
// Résolution d'une manche (onglet du tableau du MJ) : corrections, indice de fin, victoires solitaires.
import { describe, test, expect, afterEach, vi } from "vitest";
import { screen, within, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";
import { gmConfig, openGm, HEADING_ORDER } from "../testing/gm.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Scénario 21 : aucun loup, un Bouffon.
const ROLES = ["Voyante", "Reclus", "Salvateur", "Chasseur", "Sorcière", "Soldat", "Empathe", "Bouffon"];
const TEAM = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay", "Gus", "Hugo"].map((name, i) => ({ name, role: ROLES[i] }));
const idOf = (seed, name) => seed.getState().players.find((p) => p.name === name).id;

// Chaque joueur nommé perd une vie par le vote dans la manche 1, puis une autre dans la manche 2 : il est éliminé.
async function eliminateByVote(seed, names) {
  const lose = async () => { for (const n of names) await seed.dispatch({ type: "record", kind: "loss", target: idOf(seed, n), cause: "vote" }); };
  await lose();
  await seed.dispatch({ type: "ring" });
  await seed.dispatch({ type: "openManche", phase: "2" });
  await lose();
}
const mount = async (prepare) => ({ user: userEvent.setup(), ...(await mountView(() => import("./Gm.jsx"), { players: TEAM, config: await gmConfig(), prepare })) });

describe("corrections dans la résolution", () => {
  test("le plus voté perd 1 vie, et Annuler rend la vie", async () => {
    const { user } = await mount(async (seed) => {
      await seed.dispatch({ type: "vote", actor: idOf(seed, "Ana"), target: idOf(seed, "Cléo") });
      await seed.dispatch({ type: "vote", actor: idOf(seed, "Bob"), target: idOf(seed, "Cléo") });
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
    const { user } = await mount((seed) => seed.dispatch({ type: "vote", actor: idOf(seed, "Ana"), target: idOf(seed, "Cléo") }));
    await openGm(user, "Résolution");
    await user.click(screen.getByRole("button", { name: "Évitée…" }));
    await screen.findByText(/Évitée : Cléo · Soldat/);
  });

  test("égalité : le MJ choisit qui perd une vie", async () => {
    const { user } = await mount(async (seed) => {
      await seed.dispatch({ type: "vote", actor: idOf(seed, "Ana"), target: idOf(seed, "Cléo") });
      await seed.dispatch({ type: "vote", actor: idOf(seed, "Bob"), target: idOf(seed, "Dan") });
    });
    await openGm(user, "Résolution");
    expect(screen.getByText(/Égalité/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Dan perd 1 vie" }));
    await screen.findByText(/−1 vie : Dan/);
  });

  test("un refus des règles s'affiche en français", async () => {
    const { user } = await mount(async (seed) => {
      await seed.dispatch({ type: "vote", actor: idOf(seed, "Ana"), target: idOf(seed, "Cléo") });
      await seed.dispatch({ type: "record", kind: "loss", target: idOf(seed, "Cléo"), cause: "vote" });
    });
    await openGm(user, "Résolution");
    await user.click(screen.getByRole("button", { name: "Le plus voté perd 1 vie" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Une seule vie perdue par manche/);
  });
});

describe("indice de fin et victoires solitaires", () => {
  test("partie sans loup : l'indice apparaît au 3e innocent éliminé par le vote, pas avant", async () => {
    const two = await mount((seed) => eliminateByVote(seed, ["Ana", "Bob"]));
    await openGm(two.user, "Résolution");
    expect(screen.queryByText(/Indice de fin/)).toBeNull();
    cleanup();
    const three = await mount((seed) => eliminateByVote(seed, ["Ana", "Bob", "Cléo"]));
    await openGm(three.user, "Résolution");
    expect(screen.getByText(/Indice de fin : 3 innocents éliminés par le vote : le village a perdu/)).toBeTruthy();
  });

  test("le Bouffon éliminé par le vote annonce sa victoire, et le cocher est gardé", async () => {
    const { user, host } = await mount((seed) => eliminateByVote(seed, ["Hugo"]));
    await openGm(user, "Résolution");
    expect(screen.getByText(/Victoire solitaire : Hugo \(Bouffon\) a été éliminé\(e\) par le vote : il gagne\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Fin de partie" }));
    const box = screen.getByRole("checkbox", { name: /Hugo \(Bouffon\)/ });
    expect(box.checked).toBe(false);
    await user.click(box);
    await waitFor(() => expect(host.getState().conclusion.solos).toEqual([idOf(host, "Hugo")]));
    // Revenir sur l'onglet garde la case cochée.
    await user.click(screen.getByRole("button", { name: "Résolution" }));
    await user.click(screen.getByRole("button", { name: "Fin de partie" }));
    expect(screen.getByRole("checkbox", { name: /Hugo \(Bouffon\)/ }).checked).toBe(true);
  });

  test("sans rôle solitaire, l'onglet Fin le dit", async () => {
    const { user } = await mountView(() => import("./Gm.jsx"), { players: TEAM.slice(0, 6).map((p, i) => ({ ...p, role: ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur", "Ivrogne"][i] })), config: await gmConfig() }).then((m) => ({ user: userEvent.setup(), ...m }));
    await openGm(user, "Fin de partie");
    expect(screen.getByText("Aucun rôle solitaire dans cette partie.")).toBeTruthy();
  });
});

test("la résolution passe la vérification d'accessibilité, avec des votes et un indice", async () => {
  const { user, container } = await mount(async (seed) => {
    await eliminateByVote(seed, ["Ana", "Bob", "Cléo", "Hugo"]);
    await seed.dispatch({ type: "vote", actor: idOf(seed, "Dan"), target: idOf(seed, "Eve") });
  });
  await openGm(user, "Résolution");
  await assertAccessible(container, HEADING_ORDER);
});

describe("l'onglet suit la partie", () => {
  test("quand le MJ ouvre la manche suivante, l'onglet passe sur elle (sinon ses boutons rejouent la manche d'avant)", async () => {
    const { user, host } = await mount();
    await openGm(user, "Résolution");
    expect(screen.getByLabelText("Manche").value).toBe("1");
    await host.dispatch({ type: "ring" });
    await host.dispatch({ type: "openManche", phase: "2" });
    await waitFor(() => expect(screen.getByLabelText("Manche").value).toBe("2"));
  });

  test("au conseil final sans gagnant, le décompte est proposé", async () => {
    const { user, host } = await mount();
    await openGm(user, "Résolution");
    expect(screen.queryByText(/Décompte du conseil final/)).toBeNull();
    for (const phase of ["2", "3", "4"]) { await host.dispatch({ type: "ring" }); await host.dispatch({ type: "openManche", phase }); }
    expect((await screen.findByText(/Décompte du conseil final/)).textContent).toMatch(/Plus de la moitié des joueurs sont encore actifs/);
  });
});
