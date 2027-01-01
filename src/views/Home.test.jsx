// @vitest-environment jsdom
// Accueil : ce que voit le MJ avant et pendant une partie, reprise depuis un fichier ou la copie de secours.
import { test, describe, expect, vi, afterEach, beforeEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mountView, assertAccessible } from "../testing/views.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
beforeEach(() => { window.location.hash = ""; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const home = (opts) => mountView(() => import("./Home.jsx"), opts);
const fileOf = (content) => new File([typeof content === "string" ? content : JSON.stringify(content)], "partie.json", { type: "application/json" });
const upload = (container, file) => userEvent.setup().upload(container.querySelector('input[type="file"]'), file);

describe("sans partie", () => {
  test("propose de commencer, de suivre en tant que MJ, et mène aux bonnes pages", async () => {
    const user = userEvent.setup();
    const { container } = await home({ players: null });
    expect(screen.getByRole("heading", { name: "Commencer" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Partie en cours" })).toBeNull();
    await assertAccessible(container);
    await user.click(screen.getByRole("button", { name: "Démarrer une partie" }));
    expect(window.location.hash).toBe("#/nouvelle");
    await user.click(screen.getByRole("button", { name: "Tableau du MJ" }));
    expect(window.location.hash).toBe("#/mj");
    await user.click(screen.getByRole("button", { name: "Écran de la maison" }));
    expect(window.location.hash).toBe("#/ecran");
    await user.click(screen.getByRole("button", { name: "Confessionnal libre" }));
    expect(window.location.hash).toBe("#/confessionnal");
  });

  test("un fichier qui n'est pas une sauvegarde affiche une erreur", async () => {
    const { container } = await home({ players: null });
    await upload(container, fileOf("pas du json"));
    expect((await screen.findByRole("alert")).textContent).toBe("Ce fichier n'est pas une sauvegarde de partie.");
  });

  test("une sauvegarde valide ouvre la salle de jeu sans confirmation", async () => {
    const { container, app } = await home({ players: null });
    const saved = app.engine.newState({ code: "ZZZZ", gm: {}, bells: [], players: [{ name: "Ana", role: "Voyante" }, { name: "Bob", role: "Reclus" }] });
    await upload(container, fileOf(saved));
    await waitFor(() => expect(window.location.hash).toBe("#/salle"));
  });
});

describe("avec une partie", () => {
  test("résume la partie en cours et mène à la salle et au tableau du MJ", async () => {
    const user = userEvent.setup();
    const { container } = await home();
    expect(screen.getByRole("heading", { name: "Partie en cours" })).toBeTruthy();
    expect(screen.getByText("ABCD")).toBeTruthy();
    expect(screen.getByText(/6 joueurs/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Autre partie" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Suivre la partie en tant que MJ" })).toBeNull();
    await assertAccessible(container);
    await user.click(screen.getByRole("button", { name: "Ouvrir la salle de jeu" }));
    expect(window.location.hash).toBe("#/salle");
    await user.click(screen.getAllByRole("button", { name: "Tableau du MJ" })[0]);
    expect(window.location.hash).toBe("#/mj");
  });

  test("le bouton Sauvegarder télécharge un fichier JSON", async () => {
    const user = userEvent.setup();
    URL.createObjectURL ||= () => "blob:test";
    URL.revokeObjectURL ||= () => {};
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await home();
    await user.click(screen.getByRole("button", { name: "Sauvegarder (fichier)" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].type).toBe("application/json");
  });

  test("remplacer la partie demande confirmation, et refuser ne change rien", async () => {
    const { container, app } = await home();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const other = app.engine.newState({ code: "ZZZZ", gm: {}, bells: [], players: [{ name: "Ana", role: "Voyante" }, { name: "Bob", role: "Reclus" }] });
    await upload(container, fileOf(other));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith("Remplacer la partie enregistrée dans ce navigateur par ce fichier ?"));
    expect(window.location.hash).toBe("");
    confirm.mockReturnValue(true);
    await upload(container, fileOf({ ...other, config: { ...other.config, code: "YYYY" } }));
    await waitFor(() => expect(window.location.hash).toBe("#/salle"));
  });

  test("propose la copie de secours d'une autre partie et la reprend", async () => {
    const user = userEvent.setup();
    const other = (app) => app.engine.newState({ code: "COPY", gm: {}, bells: [], players: [{ name: "Ana", role: "Voyante" }, { name: "Bob", role: "Reclus" }] });
    await home({ prepare: (_seed, app) => app.db.kvPut("replica", other(app)) });
    expect(await screen.findByRole("heading", { name: "Copie de secours sur cet appareil" })).toBeTruthy();
    expect(screen.getByText("COPY")).toBeTruthy();
    expect(screen.getByText(/2 joueurs/, { selector: "p" })).toBeTruthy();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: /Reprendre ici/ }));
    await waitFor(() => expect(window.location.hash).toBe("#/salle"));
  });

  test("ne propose pas une copie identique à la partie en cours", async () => {
    await home({ prepare: (seed, app) => app.db.kvPut("replica", seed.getState()) });
    await new Promise((r) => setTimeout(r, 50)); // attente-negative: on prouve une absence, rien à attendre
    expect(screen.queryByRole("heading", { name: "Copie de secours sur cet appareil" })).toBeNull();
  });
});
