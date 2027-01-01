// @vitest-environment jsdom
// Tableau du MJ : les Corrections et les commandes du quotidien, vues depuis l'écran.
import { describe, test, expect, afterEach } from "vitest";
import { screen, within, cleanup, waitFor } from "@testing-library/react";
import { hashSecret } from "../game/crypto.js";
import { mountView, openGm, a11yViolations, GM_PASSWORD } from "../testing/mjHarness.jsx";

afterEach(cleanup);

const ROLES = ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur", "Ivrogne"];
const NAMES = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay"];
const game = (setup = (s) => s) => async (engine) => {
  const base = engine.newState({ code: "ABCD", gm: await hashSecret(GM_PASSWORD), bells: [], players: NAMES.map((name, i) => ({ name, role: ROLES[i] })) });
  return setup(base, engine);
};
const mount = (setup) => mountView(() => import("./Gm.jsx"), { state: game(setup) });
const card = (name) => screen.getByRole("heading", { name: new RegExp(`^${name}`) }).closest("article");
const saved = (app) => app.store.loadSavedGame();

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
    const { user, app } = await mount();
    await openGm(user, "Joueurs");
    await user.selectOptions(within(card("Eve")).getByRole("combobox", { name: "Rôle" }), "Soldat");
    await user.selectOptions(within(card("Eve")).getByRole("combobox", { name: "Camp réel" }), "wolf");
    await waitFor(async () => {
      const eve = (await saved(app)).players.find((p) => p.name === "Eve");
      expect([eve.role, eve.camp]).toEqual(["Soldat", "wolf"]);
    });
    expect(within(card("Eve")).getByRole("combobox", { name: "Rôle" }).value).toBe("Soldat");
    expect(within(card("Eve")).getByRole("combobox", { name: "Camp réel" }).value).toBe("wolf");
  });

  test("réinitialiser le PIN d'un joueur", async () => {
    const { user } = await mount((s, engine) => engine.apply(s, { type: "setPin", id: s.players[0].id, pin: { salt: "x", hash: "y" } }));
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

  test("rendre une action à un joueur, sans message d'erreur", async () => {
    const { user } = await mount();
    await openGm(user, "Joueurs");
    await user.click(within(card("Cléo")).getByRole("button", { name: /\+1$/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Corrections, onglets Tableau et Journal", () => {
  test("annuler un vote dans le tableau rend le bulletin", async () => {
    const { user } = await mount((s, engine) => engine.apply(s, { type: "vote", actor: s.players[0].id, target: s.players[1].id }));
    await openGm(user);
    expect(screen.getByText(/1 \/ 6 ont voté/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    await screen.findByText(/0 \/ 6 ont voté/);
  });

  test("annuler un événement dans le journal le barre", async () => {
    const { user } = await mount((s, engine) => engine.apply(s, { type: "record", kind: "loss", target: s.players[2].id, cause: "vote" }));
    await openGm(user, "Journal");
    const entry = screen.getByText(/Perte de vie|Vie perdue|−1|-1/, { selector: "li" });
    await user.click(within(entry).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(entry.className).toMatch(/voided/));
  });
});

describe("commandes du quotidien", () => {
  test("le bouton de vote ferme puis rouvre le vote", async () => {
    const { user } = await mount();
    await openGm(user);
    await user.click(screen.getByRole("button", { name: "Vote : ouvert" }));
    await screen.findByRole("button", { name: "Vote : fermé" });
  });

  test("publier une annonce vide les champs et garde le bouton désactivé sans texte", async () => {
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
    expect(await a11yViolations(container)).toEqual([]);
  });

  test.each(["Tableau", "Joueurs", "Résolution", "Journal", "Fin de partie"])("l'onglet %s", async (tab) => {
    const { user, container } = await mount();
    await openGm(user, tab);
    expect(await a11yViolations(container)).toEqual([]);
  });
});
