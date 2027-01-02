// @vitest-environment jsdom
// Tableau du MJ : les Corrections et les commandes du quotidien, vues depuis l'écran.
import { describe, test, expect, afterEach, vi } from "vitest";
import { screen, within, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";
import { gmConfig, openGm, HEADING_ORDER } from "../testing/gm.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(cleanup);

const ROLES = ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur", "Ivrogne"];
const TEAM = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay"].map((name, i) => ({ name, role: ROLES[i] }));
const mount = async (prepare) => ({ user: userEvent.setup(), ...(await mountView(() => import("./Gm.jsx"), { players: TEAM, config: await gmConfig(), prepare })) });
const idOf = (seed, name) => seed.getState().players.find((p) => p.name === name).id;
const card = (name) => screen.getByRole("heading", { name: new RegExp(`^${name}`) }).closest("article");

describe("entrée du MJ", () => {
  test("un mauvais mot de passe est refusé, le bon ouvre le tableau", async () => {
    const { user } = await mount();
    await user.type(await screen.findByLabelText("Mot de passe"), "faux");
    await user.click(screen.getByRole("button", { name: "Ouvrir le tableau" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Mot de passe incorrect.");
    await user.clear(screen.getByLabelText("Mot de passe"));
    await openGm(user);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Tableau du MJ/);
  });
});

describe("victoire atteinte", () => {
  test("un bandeau propose de terminer la partie, sur n'importe quel onglet", async () => {
    const { user } = await mount(async (seed) => {
      for (const n of ["Ana", "Bob"]) for (let i = 0; i < 2; i++) await seed.dispatch({ type: "record", kind: "loss", target: idOf(seed, n), cause: "hunter" });
    });
    await openGm(user, "Journal");
    expect(screen.getByText(/Plus aucun loup actif/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Terminer la partie" }));
    await waitFor(() => expect(screen.queryByText(/Plus aucun loup actif/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Fin de partie" }));
    expect(await screen.findByRole("heading", { name: /Partie terminée/ })).toBeTruthy();
  });
});

describe("onglet Fin de partie", () => {
  test("avertit si le conseil final n'est pas atteint, demande confirmation, puis termine avec un récap", async () => {
    const { user } = await mount();
    await openGm(user, "Fin de partie");
    expect(screen.getByText(/conseil final n'a pas encore été atteint/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Terminer la partie" }).disabled).toBe(true); // pas de résultat
    await user.selectOptions(screen.getByLabelText("Résultat annoncé par le MJ"), "village");
    await waitFor(() => expect(screen.getByRole("button", { name: "Terminer la partie" }).disabled).toBe(false));
    await user.type(screen.getByLabelText(/Message de victoire/), "Bravo le village");
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: "Terminer la partie" }));
    expect(screen.queryByRole("heading", { name: /Partie terminée/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Terminer la partie" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("heading", { name: /Partie terminée/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Publier dans le classement" }).href).toMatch(/\/issues\/new\?title=Classement/);
    expect(screen.getByRole("heading", { name: "Récap de la partie" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Rouvrir la partie" }));
    expect(await screen.findByRole("heading", { name: "Terminer la partie" })).toBeTruthy();
  });
});

describe("Corrections, onglet Joueurs", () => {
  test("−1 vie puis +1 vie changent les cœurs, +1 vie à 2 vies est refusé en français", async () => {
    const { user } = await mount();
    await openGm(user, "Joueurs");
    await user.click(within(card("Cléo")).getByRole("button", { name: "−1 vie" }));
    await waitFor(() => within(card("Cléo")).getByLabelText("1 vie"));
    await user.click(within(card("Cléo")).getByRole("button", { name: "+1 vie" }));
    await waitFor(() => within(card("Cléo")).getByLabelText("2 vies"));
    await user.click(within(card("Cléo")).getByRole("button", { name: "+1 vie" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Ce joueur a déjà ses 2 vies.");
  });

  test("deux −1 vie éliminent : le joueur passe en fantôme et ne peut plus être retiré", async () => {
    const { user } = await mount();
    await openGm(user, "Joueurs");
    const minus = () => within(card("Dan")).getByRole("button", { name: "−1 vie" });
    await user.click(minus());
    await user.click(minus());
    await waitFor(() => within(card("Dan")).getByLabelText("éliminé"));
    expect(minus().disabled).toBe(true);
  });

  test("changer le rôle et le camp", async () => {
    const { user, host } = await mount();
    await openGm(user, "Joueurs");
    await user.selectOptions(within(card("Eve")).getByRole("combobox", { name: "Rôle" }), "Soldat");
    await user.selectOptions(within(card("Eve")).getByRole("combobox", { name: "Camp réel" }), "wolf");
    await waitFor(() => {
      const eve = host.getState().players.find((p) => p.name === "Eve");
      expect([eve.role, eve.camp]).toEqual(["Soldat", "wolf"]);
    });
    expect(within(card("Eve")).getByRole("combobox", { name: "Rôle" }).value).toBe("Soldat");
    expect(within(card("Eve")).getByRole("combobox", { name: "Camp réel" }).value).toBe("wolf");
  });

  test("réinitialiser le PIN d'un joueur", async () => {
    const { user } = await mount((seed) => seed.dispatch({ type: "setPin", id: idOf(seed, "Ana"), pin: { salt: "x", hash: "y" } }));
    await openGm(user, "Joueurs");
    await user.click(within(card("Ana")).getByRole("button", { name: "Réinitialiser le PIN" }));
    await within(card("Ana")).findByRole("button", { name: "PIN non choisi" });
  });

  test("ajouter un joueur en retard, et refuser un nom doublon", async () => {
    const { user } = await mount();
    await openGm(user, "Joueurs");
    await user.type(screen.getByPlaceholderText("Ajouter un joueur en retard"), "Zoé");
    await user.click(screen.getByRole("button", { name: "Ajouter" }));
    await screen.findByRole("heading", { name: /^Zoé/ });
    await user.type(screen.getByPlaceholderText("Ajouter un joueur en retard"), "zoé");
    await user.click(screen.getByRole("button", { name: "Ajouter" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Ce nom existe déjà.");
  });

  test("retirer un joueur qui n'a rien fait, après confirmation ; refus s'il a déjà voté", async () => {
    const { user, host } = await mount();
    await openGm(user, "Joueurs");
    vi.stubGlobal("confirm", () => true);
    await user.click(within(card("Fay")).getByRole("button", { name: "Retirer du jeu" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /^Fay/ })).toBeNull());
    await host.dispatch({ type: "vote", actor: idOf(host, "Ana"), target: idOf(host, "Bob") });
    await user.click(within(card("Ana")).getByRole("button", { name: "Retirer du jeu" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/apparaît déjà dans le journal/);
    vi.unstubAllGlobals();
  });

  test("publier une rumeur : message, rumeur marquée publiée, annonce créée ; annuler l'annonce la rend publiable", async () => {
    const { user, host } = await mount(async (seed) => { await seed.dispatch({ type: "rumor", text: "Quelqu'un ment." }); });
    await openGm(user);
    const panel = screen.getByRole("heading", { name: /Rumeurs à lire \(1\)/ }).closest("section");
    await user.click(within(panel).getByRole("button", { name: "Publier" }));
    expect((await within(panel).findByRole("status")).textContent).toMatch(/Rumeur publiée/);
    expect(within(panel).getByText(/^\s*· publiée/)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /Publiée/ }).disabled).toBe(true);
    const announce = host.getState().events.find((e) => e.kind === "announce");
    expect(announce.detail).toBe("Rumeur : Quelqu'un ment.");
    await host.dispatch({ type: "void", ref: announce.id });
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Publier" }).disabled).toBe(false));
  });

  test("rendre une action à un joueur, sans message d'erreur", async () => {
    const { user } = await mount();
    await openGm(user, "Joueurs");
    await user.click(within(card("Cléo")).getByRole("button", { name: /\+1$/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Corrections, onglets Tableau et Journal", () => {
  test("annuler un vote dans le tableau rend le bulletin", async () => {
    const { user } = await mount((seed) => seed.dispatch({ type: "vote", actor: idOf(seed, "Ana"), target: idOf(seed, "Bob") }));
    await openGm(user);
    expect(screen.getByText(/1 \/ 6 ont voté/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    await screen.findByText(/0 \/ 6 ont voté/);
  });

  test("annuler un événement dans le journal le barre", async () => {
    const { user } = await mount((seed) => seed.dispatch({ type: "record", kind: "loss", target: idOf(seed, "Cléo"), cause: "vote" }));
    await openGm(user, "Journal");
    const entry = screen.getAllByRole("listitem").find((li) => li.textContent.includes("(-1 vie)"));
    await user.click(within(entry).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(entry.className).toMatch(/voided/));
  });
});

describe("commandes du quotidien", () => {
  test("le bouton de vote ferme le vote", async () => {
    const { user } = await mount();
    await openGm(user);
    await user.click(screen.getByRole("button", { name: "Vote : ouvert" }));
    await screen.findByRole("button", { name: "Vote : fermé" });
  });

  test("publier une annonce vide le champ, et le bouton reste désactivé sans texte", async () => {
    const { user } = await mount();
    await openGm(user);
    const publish = screen.getByRole("button", { name: "Publier" });
    expect(publish.disabled).toBe(true);
    await user.type(screen.getByPlaceholderText("Annonce affichée dans la salle de jeu"), "Le village dort");
    await user.click(publish);
    await waitFor(() => expect(screen.getByPlaceholderText("Annonce affichée dans la salle de jeu").value).toBe(""));
  });
});

describe("accessibilité", () => {
  test("la porte d'entrée", async () => {
    const { container } = await mount();
    await screen.findByLabelText("Mot de passe");
    await assertAccessible(container, HEADING_ORDER);
  });

  test.each(["Tableau", "Joueurs", "Résolution", "Journal", "Fin de partie"])("l'onglet %s", async (tab) => {
    const { user, container } = await mount();
    await openGm(user, tab);
    await assertAccessible(container, HEADING_ORDER);
  });
});
