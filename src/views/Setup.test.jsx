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

test("avec MJ, le bouton suggère un symbole qui remplit le champ, un autre à chaque clic", async () => {
  const { user } = await mount();
  const field = screen.getByRole("textbox", { name: /Symbole de meute/ });
  expect(field.value).toBe("");
  await user.click(screen.getByRole("button", { name: /Suggérer un symbole/ }));
  const first = field.value;
  expect(first).toMatch(/^(Geste|Phrase de code|Objet caché) : /);
  await user.click(screen.getByRole("button", { name: /Suggérer un symbole/ }));
  expect(field.value).not.toBe(first);
  await user.clear(field);
  await user.type(field, "mon propre symbole"); // il reste modifiable à la main
  expect(field.value).toBe("mon propre symbole");
});

test("les heures des interventions partent de l'heure actuelle, et suivent le nombre de joueurs tant qu'on n'y touche pas", async () => {
  const { user } = await mount();
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const first = () => screen.getByLabelText(/Intervention 1/).value;
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  expect(Math.abs(minutes(first()) - now) % 1440).toBeLessThanOrEqual(1);
  expect(minutes(screen.getByLabelText(/Intervention 2/).value) - minutes(first())).toBe(15);
  await pickScenario(user, "14. Première nuit à huit (8 joueurs)"); // 7 joueurs et plus : 15, 20, 20, 20 minutes
  expect((minutes(screen.getByLabelText(/Intervention 3/).value) - minutes(first()) + 1440) % 1440).toBe(35);
  await user.clear(screen.getByLabelText(/Intervention 1/));
  await user.type(screen.getByLabelText(/Intervention 1/), "18:00"); // une heure choisie à la main reste la référence
  await pickScenario(user, "7. Huis clos (6 joueurs)");
  expect(first()).toBe("18:00");
  expect(screen.getByLabelText(/Intervention 2/).value).toBe("18:15");
});

describe("partie sans MJ (bêta)", () => {
  const toggle = () => screen.getByRole("checkbox", { name: /Jouer sans maître du jeu/ });
  const nameBoxes = () => screen.getAllByRole("textbox", { name: /^Nom du joueur/ });
  const launch = (user) => user.click(screen.getByRole("button", { name: "Lancer la partie" }));

  test("affiche l'avertissement bêta et cache le mot de passe", async () => {
    const { user } = await mount();
    await user.click(toggle());
    expect(screen.getByText(/Bêta, à tester/)).toBeTruthy();
    expect(screen.queryByLabelText("Mot de passe")).toBeNull();
  });

  test("les rôles ne sont jamais affichés : ni liste de rôles, ni mélange, ni ligne à retirer", async () => {
    const { user } = await mount();
    await user.click(toggle());
    await pickScenario(user, "7. Huis clos (6 joueurs)");
    expect(screen.queryAllByRole("combobox", { name: /Rôle du joueur/ })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Mélanger/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Retirer le joueur/ })).toBeNull();
    expect(screen.getByText(/resteront cachés/)).toBeTruthy();
    expect(screen.queryByText(/les règles prévoient/)).toBeNull();
  });

  test("avertit pour les rôles d'un scénario qui ont besoin d'un MJ", async () => {
    const { user } = await mount();
    await user.click(toggle());
    await user.click(await screen.findByRole("button", { name: /Charger un scénario/ }));
    expect(screen.getAllByText(/Sans MJ, sans effet :/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Choisir 4. Contagion (14 joueurs)" }));
    expect(screen.getByText(/ces rôles n'ont aucun effet : .*Gitane/)).toBeTruthy();
  });

  test("lance sans mot de passe : rôles tirés au sort parmi ceux du scénario, config.auto, pas de hachage MJ", async () => {
    const { user, session } = await mount();
    await user.click(toggle());
    await pickScenario(user, "7. Huis clos (6 joueurs)");
    for (const [i, name] of NAMES_6.entries()) await user.type(nameBoxes()[i], name);
    await launch(user);
    await waitFor(() => expect(session().host).toBeTruthy());
    const state = session().host.getState();
    expect(state.config).toMatchObject({ auto: true, gm: null, scenario: "7. Huis clos" }); // gardé pour les statistiques par scénario
    expect(state.players.map((p) => p.name)).toEqual(NAMES_6);
    expect(state.players.map((p) => p.role).sort()).toEqual(["Chasseur", "Ivrogne", "Loup simple", "Loup simple", "Salvateur", "Voyante"]);
    // Les quêtes du scénario d'abord, puis les autres en réserve, sans doublon (auto.js en propose 2)
    const quests = state.config.quests;
    expect(quests[0]).toMatchObject({ name: "Dessin dans le dos", scenario: true });
    expect(quests.slice(1).every((q) => q.scenario === false)).toBe(true);
    expect(new Set(quests.map((q) => q.name)).size).toBe(quests.length);
    expect(quests.length).toBeGreaterThan(2);
  });

  test("le symbole de meute est tiré au sort, sans objet caché, et n'est pas demandé", async () => {
    const { user, session } = await mount();
    await user.click(toggle());
    expect(screen.queryByLabelText(/Symbole de meute/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Suggérer un symbole/ })).toBeNull();
    await pickScenario(user, "7. Huis clos (6 joueurs)");
    for (const [i, name] of NAMES_6.entries()) await user.type(nameBoxes()[i], name);
    await launch(user);
    await waitFor(() => expect(session().host).toBeTruthy());
    const { symbol } = session().host.getState().config;
    expect(symbol).toMatch(/^(Geste|Phrase de code) : /);
  });

  test("refus : pas de scénario, ou un nombre de joueurs qui ne colle pas", async () => {
    const { user } = await mount();
    await user.click(toggle());
    for (const [i, name] of NAMES_6.entries()) await user.type(nameBoxes()[i], name);
    await launch(user);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Choisis un scénario/);
    await pickScenario(user, "14. Première nuit à huit (8 joueurs)");
    await launch(user);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/8 rôles : il faut 8 joueurs \(tu en as 6\)/));
  });

  test("décocher la case n'affiche pas les rôles déjà tirés", async () => {
    const { user } = await mount();
    await user.click(toggle());
    await pickScenario(user, "7. Huis clos (6 joueurs)");
    await user.click(toggle());
    expect(rolesShown()).toEqual(["", "", "", "", "", ""]);
  });
});

test("Setup passe la vérification d'accessibilité", async () => {
  const { container, user } = await mount();
  await user.click(await screen.findByRole("button", { name: /Charger un scénario/ }));
  await screen.findByRole("dialog", { name: "Choisir un scénario" });
  await assertAccessible(container, HEADING_ORDER);
});

describe("joueurs déjà venus", () => {
  const record = (id, names) => ({ id, date: id, result: "village", players: names.map((name) => ({ name, role: "Voyante", wolf: false, won: true })) });
  const mountKnown = async () => ({ user: userEvent.setup(), ...(await mountView(() => import("./Setup.jsx"), {
    prepare: async (seed, app) => { await app.db.kvPut("leaderboard", [record("1", ["Ana", "Bob"]), record("2", ["Bob", "Cléo"])]); },
  })) });

  test("propose les noms du classement, les plus réguliers d'abord, et un clic remplit la première case vide", async () => {
    const { user } = await mountKnown();
    const group = await screen.findByRole("group", { name: "Joueurs déjà venus" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["+ Bob", "+ Ana", "+ Cléo"]);
    await user.type(nameBox(1), "Ana");
    expect(within(group).queryByRole("button", { name: "+ Ana" })).toBeNull(); // déjà saisi
    await user.click(within(group).getByRole("button", { name: "+ Bob" }));
    expect(nameBox(2).value).toBe("Bob");
    expect(nameBox(1).value).toBe("Ana");
  });

  test("s'il n'y a plus de case vide, ajoute un joueur", async () => {
    const { user } = await mountKnown();
    await fillPlayers(user, ["A", "B", "C", "D", "E", "F"]);
    await user.click(await screen.findByRole("button", { name: "+ Cléo" }));
    expect(nameBox(7).value).toBe("Cléo");
  });

  test("sans classement, rien n'est proposé", async () => {
    await mount();
    expect(screen.queryByRole("group", { name: "Joueurs déjà venus" })).toBeNull();
  });
});
