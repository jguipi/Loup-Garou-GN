// @vitest-environment jsdom
// Écran de la maison : il montre seulement ce que les villageois ont le droit de voir.
import { describe, test, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { mountView, assertAccessible } from "../testing/views.jsx";

vi.mock("peerjs", () => ({ default: class { on() {} destroy() {} reconnect() {} } }));
afterEach(cleanup);

const ROLES = ["Loup simple", "Loup blanc", "Voyante", "Salvateur", "Chasseur", "Ivrogne"];
const TEAM = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay"].map((name, i) => ({ name, role: ROLES[i] }));
const PIN = { salt: "SELPIN123", hash: "HACHEPIN456" };

// Une partie pleine de secrets : PIN, notes, mission, camp changé, vote, action, rumeur, réponse privée.
async function secrets(seed) {
  const [ana, bob, cleo, dan, eve] = seed.getState().players.map((p) => p.id);
  await seed.dispatch({ type: "setPin", id: ana, pin: PIN });
  await seed.dispatch({ type: "setFlag", id: bob, flag: "notes", value: "NOTE-SECRETE" });
  await seed.dispatch({ type: "setFlag", id: bob, flag: "mission", value: "MISSION-SECRETE" });
  await seed.dispatch({ type: "setCamp", id: eve, camp: "wolf" });
  await seed.dispatch({ type: "vote", actor: ana, target: cleo });
  await seed.dispatch({ type: "action", actor: cleo, power: "voyante", targets: [ana] });
  await seed.dispatch({ type: "rumor", text: "RUMEUR-SECRETE" });
  await seed.dispatch({ type: "answer", target: dan, text: "REPONSE-PRIVEE" });
  await seed.dispatch({ type: "record", kind: "loss", target: dan, cause: "vote" });
  await seed.dispatch({ type: "announce", text: "Le village se réveille" });
}
const mount = () => mountView(() => import("./Screen.jsx"), { players: TEAM, config: { gm: { salt: "SELMJ", hash: "HACHEMJ" }, symbol: "SYMBOLE-SECRET" }, prepare: secrets });

describe("écran de la maison", () => {
  test("montre la manche, les vies et les annonces du MJ", async () => {
    await mount();
    expect(await screen.findByText("Le village se réveille")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByText("Ana").closest("div").textContent).toContain("❤️ ❤️");
    expect(screen.getByText("Dan").closest("div").textContent).toContain("❤️ ❌");
    expect(screen.getByText("Vote ouvert")).toBeTruthy();
  });

  test("n'affiche jamais rôle, camp, PIN, vote, action, rumeur ni message privé", async () => {
    await mount();
    await screen.findByText("Le village se réveille");
    const page = document.body.innerHTML;
    for (const secret of [
      ...ROLES, "wolf", "Loups", "SYMBOLE-SECRET", "SELPIN123", "HACHEPIN456", "SELMJ", "HACHEMJ",
      "NOTE-SECRETE", "MISSION-SECRETE", "RUMEUR-SECRETE", "REPONSE-PRIVEE",
    ]) expect(page, secret).not.toContain(secret);
    // Ni qui a voté pour qui, ni quelle action a été jouée.
    expect(page).not.toContain("→");
    expect(page).not.toMatch(/bulletin|voté|enquête/i);
  });

  test("partie terminée : message de victoire et informations, rôles seulement si le MJ le veut", async () => {
    await mountView(() => import("./Screen.jsx"), { players: TEAM, config: { gm: { salt: "S", hash: "H" } }, prepare: async (seed) => {
      await seed.dispatch({ type: "conclude", winner: "village", notes: "NOTE-PRIVEE", solos: [] });
      await seed.dispatch({ type: "endGame", message: "Le village a gagné !", info: "Merci d'avoir joué", reveal: false });
    } });
    expect(await screen.findByText("Le village a gagné !")).toBeTruthy();
    expect(screen.getByText("Merci d'avoir joué")).toBeTruthy();
    expect(screen.getByText("🏁 Partie terminée")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("NOTE-PRIVEE");
    expect(screen.queryByText("Qui était qui")).toBeNull();
  });

  test("sans partie sur l'appareil, demande le code de la partie", async () => {
    const { container } = await mountView(() => import("./Screen.jsx"), { players: null });
    expect(await screen.findByLabelText("Code de la partie")).toBeTruthy();
    await assertAccessible(container);
  });

  test("passe la vérification d'accessibilité", async () => {
    const { container } = await mount();
    await screen.findByText("Le village se réveille");
    await assertAccessible(container);
  });
});
