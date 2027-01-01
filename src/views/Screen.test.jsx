// @vitest-environment jsdom
// Écran de la maison : il montre seulement ce que les villageois ont le droit de voir.
import { describe, test, expect, afterEach } from "vitest";
import { screen, within, cleanup } from "@testing-library/react";
import { mountView, a11yViolations } from "../testing/mjHarness.jsx";

afterEach(cleanup);

const ROLES = ["Loup simple", "Loup blanc", "Voyante", "Salvateur", "Chasseur", "Ivrogne"];
const NAMES = ["Ana", "Bob", "Cléo", "Dan", "Eve", "Fay"];
const PIN = { salt: "SELPIN123", hash: "HACHEPIN456" };

// Une partie pleine de secrets : PIN, notes, mission, votes, actions, rumeur, réponse privée, camp changé.
const secretGame = async (engine) => {
  const run = engine.apply;
  let s = engine.newState({ code: "ABCD", gm: { salt: "SELMJ", hash: "HACHEMJ" }, bells: [], symbol: "SYMBOLE-SECRET", players: NAMES.map((name, i) => ({ name, role: ROLES[i] })) });
  const [ana, bob, cleo, dan, eve] = s.players.map((p) => p.id);
  s = run(s, { type: "setPin", id: ana, pin: PIN });
  s = run(s, { type: "setFlag", id: bob, flag: "notes", value: "NOTE-SECRETE" });
  s = run(s, { type: "setFlag", id: bob, flag: "mission", value: "MISSION-SECRETE" });
  s = run(s, { type: "setCamp", id: eve, camp: "wolf" });
  s = run(s, { type: "vote", actor: ana, target: cleo });
  s = run(s, { type: "action", actor: cleo, power: "voyante", targets: [ana] });
  s = run(s, { type: "rumor", text: "RUMEUR-SECRETE" });
  s = run(s, { type: "answer", target: dan, text: "REPONSE-PRIVEE" });
  s = run(s, { type: "record", kind: "loss", target: dan, cause: "vote" });
  s = run(s, { type: "announce", text: "Le village se réveille" });
  return s;
};
const mount = () => mountView(() => import("./Screen.jsx"), { state: secretGame });

describe("écran de la maison", () => {
  test("montre la manche, les vies et les annonces du MJ", async () => {
    await mount();
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    const ana = screen.getByText("Ana").closest("div");
    expect(ana.textContent).toContain("❤️ ❤️");
    expect(screen.getByText("Dan").closest("div").textContent).toContain("❤️ ❌");
    expect(screen.getByText("Le village se réveille")).toBeTruthy();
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

  test("sans partie sur l'appareil, demande le code de la partie", async () => {
    const { container } = await mountView(() => import("./Screen.jsx"));
    expect(await screen.findByLabelText("Code de la partie")).toBeTruthy();
    expect(await a11yViolations(container)).toEqual([]);
  });

  test("passe la vérification d'accessibilité", async () => {
    const { container } = await mount();
    await screen.findByText("Le village se réveille");
    expect(await a11yViolations(container)).toEqual([]);
  });
});
