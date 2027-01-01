// @vitest-environment jsdom
// Setup : ce que le MJ voit en préparant la partie.
import { describe, test, expect, afterEach, vi } from "vitest";
import { screen, within, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";
import { HEADING_ORDER } from "../testing/gm.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));

afterEach(cleanup);

const mount = async () => ({ user: userEvent.setup(), ...(await mountView(() => import("./Setup.jsx"), { players: null })) });
const nameBox = (i) => screen.getByRole("textbox", { name: `Nom du joueur ${i}` });
const roleBox = (i) => screen.getByRole("combobox", { name: `Rôle du joueur ${i}` });
const rolesShown = () => [1, 2, 3, 4, 5, 6].map((i) => roleBox(i).value);

// Remplit les 6 lignes : noms et rôles.
async function fillPlayers(user, names, roles = []) {
  for (const [i, name] of names.entries()) {
    await user.type(nameBox(i + 1), name);
    if (roles[i]) await user.selectOptions(roleBox(i + 1), roles[i]);
  }
}
// Ouvre la fenêtre des scénarios et choisit celui-là.
async function pickScenario(user, label) {
  await user.click(await screen.findByRole("button", { name: /Charger un scénario/ }));
  await user.click(await screen.findByRole("button", { name: `Choisir ${label}` }));
}
const VILLAGE_6 = ["Voyante", "Salvateur", "Chasseur", "Ivrogne"];
const NAMES_6 = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay"];

describe("charger un scénario", () => {
  test("remplit les rôles du scénario, mélangés, et garde les noms déjà tapés", async () => {
    const { user } = await mount();
    await user.type(nameBox(1), "Ana");
    await user.type(nameBox(2), "Bob");
    await pickScenario(user, "7. Huis clos (6 joueurs)");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rolesShown().sort()).toEqual(["Chasseur", "Ivrogne", "Loup simple", "Loup simple", "Salvateur", "Voyante"]);
    expect(nameBox(1).value).toBe("Ana");
    expect(nameBox(2).value).toBe("Bob");
  });

  test("mélange : deux chargements donnent au moins une fois un ordre différent", async () => {
    const { user } = await mount();
    const orders = new Set();
    for (let k = 0; k < 8; k++) {
      await pickScenario(user, "7. Huis clos (6 joueurs)");
      orders.add(rolesShown().join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe("fenêtre des scénarios", () => {
  const open = async (user) => user.click(await screen.findByRole("button", { name: /Charger un scénario/ }));

  test("montre pour chaque scénario son ambiance, ses rôles par camp, son twist et ses quêtes", async () => {
    const { user } = await mount();
    await open(user);
    const card = screen.getByRole("heading", { name: "Huis clos" }).closest("article");
    expect(within(card).getByText("Petit groupe, 60 minutes")).toBeTruthy();
    expect(within(card).getByText("Loup simple ×2").className).toContain("wolf");
    expect(within(card).getByText("Voyante").className).not.toContain("wolf");
    expect(within(card).getByText(/^Quêtes :/)).toBeTruthy();
    const solo = screen.getByRole("heading", { name: "Le village sous le charme" }).closest("article");
    expect(within(solo).getByText("Joueur de flûte").className).toContain("solo");
  });

  test("le filtre garde seulement les scénarios de ce nombre de joueurs", async () => {
    const { user } = await mount();
    await open(user);
    await user.selectOptions(screen.getByLabelText("Nombre de joueurs"), "8");
    expect(screen.getByRole("heading", { name: "Première nuit à huit" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Huis clos" })).toBeNull();
  });

  test("Fermer et Échap referment la fenêtre sans rien charger", async () => {
    const { user } = await mount();
    await open(user);
    await user.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await open(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rolesShown()).toEqual(["", "", "", "", "", ""]);
  });
});

describe("retirer une ligne", () => {
  test("le bouton Retirer enlève le joueur de la liste et garde les autres", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", ...VILLAGE_6]);
    await user.click(screen.getByRole("button", { name: "Retirer le joueur 2" }));
    expect(screen.queryByRole("textbox", { name: "Nom du joueur 6" })).toBeNull();
    expect(nameBox(1).value).toBe("Ana");
    expect(nameBox(2).value).toBe("Cléo");
    expect(roleBox(2).value).toBe("Voyante");
  });
});

describe("avertissement sur le nombre de loups", () => {
  test("pas d'avertissement quand le nombre de loups suit le tableau", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", ...VILLAGE_6]);
    expect(screen.queryByText(/les règles prévoient/)).toBeNull();
  });

  test("avertit quand il y a trop de loups", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", "Loup simple", ...VILLAGE_6.slice(0, 3)]);
    expect(screen.getByText(/Pour 6 joueurs, les règles prévoient 2 loups \(tu en as 3\)/)).toBeTruthy();
  });

  test("partie sans loup : avertit sans rôle solitaire, pas avec un rôle solitaire", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, [...VILLAGE_6, "Voyante", "Soldat"]);
    expect(screen.getByText(/tu en as 0/)).toBeTruthy();
    await user.selectOptions(roleBox(6), "Bouffon");
    expect(screen.queryByText(/les règles prévoient/)).toBeNull();
  });

  test("à 6 joueurs, avertit pour un Maçon", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur", "Maçon"]);
    expect(screen.getByText(/À 6 joueurs, pas de Maçons/)).toBeTruthy();
  });
});

describe("lancer la partie : refus", () => {
  async function launch(user, { password = "secret", again = password } = {}) {
    await user.type(screen.getByLabelText("Mot de passe"), password);
    await user.type(screen.getByLabelText("Encore une fois"), again);
    await user.click(screen.getByRole("button", { name: "Lancer la partie" }));
  }
  const refused = (text) => waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(text));

  test("mot de passe trop court", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", ...VILLAGE_6]);
    await launch(user, { password: "abc" });
    await refused(/au moins 4 caractères/);
  });

  test("deux mots de passe différents", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", ...VILLAGE_6]);
    await launch(user, { password: "secret", again: "autre" });
    await refused(/différents/);
  });

  test("noms doublons (sans tenir compte des majuscules)", async () => {
    const { user } = await mount();
    await fillPlayers(user, ["Ana", "ana", "Cléo", "Dan", "Eve", "Fay"], ["Loup simple", "Loup simple", ...VILLAGE_6]);
    await launch(user);
    await refused(/même nom/);
  });

  test("joueur sans rôle", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur"]);
    await launch(user);
    await refused(/besoin d'un rôle/);
  });

  test("moins de 6 joueurs", async () => {
    const { user } = await mount();
    await fillPlayers(user, NAMES_6.slice(0, 5), ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Chasseur"]);
    await launch(user);
    await refused(/de 6 à 20 joueurs/);
  });
});

describe("partie sans MJ (bêta)", () => {
  const toggle = () => screen.getByRole("checkbox", { name: /Jouer sans maître du jeu/ });

  test("affiche l'avertissement bêta et cache le mot de passe", async () => {
    const { user } = await mount();
    await user.click(toggle());
    expect(screen.getByText(/Bêta, à tester/)).toBeTruthy();
    expect(screen.queryByLabelText("Mot de passe")).toBeNull();
  });

  test("avertit pour un rôle qui a besoin d'un MJ", async () => {
    const { user } = await mount();
    await user.click(toggle());
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", "Voyante", "Salvateur", "Gitane", "Maire"]);
    expect(screen.getByText(/ces rôles n'ont aucun effet : Gitane, Maire/)).toBeTruthy();
  });

  test("lance la partie sans mot de passe : config.auto, pas de hachage MJ", async () => {
    const { user, session } = await mount();
    await user.click(toggle());
    await fillPlayers(user, NAMES_6, ["Loup simple", "Loup simple", ...VILLAGE_6]);
    await user.click(screen.getByRole("button", { name: "Lancer la partie" }));
    await waitFor(() => expect(session().host).toBeTruthy());
    expect(session().host.getState().config).toMatchObject({ auto: true, gm: null });
  });
});

test("Setup passe la vérification d'accessibilité", async () => {
  const { container, user } = await mount();
  await user.click(await screen.findByRole("button", { name: /Charger un scénario/ }));
  await screen.findByRole("dialog", { name: "Choisir un scénario" });
  await assertAccessible(container, HEADING_ORDER);
});
