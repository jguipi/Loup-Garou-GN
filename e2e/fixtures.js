import { test as base, expect } from "@playwright/test";

// Aucun accès à Internet : tout ce qui n'est pas local est refusé, et le serveur PeerJS est simulé
// (il répond « OPEN » à l'hôte, qui se voit alors en ligne).
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route((url) => !["localhost", "127.0.0.1"].includes(url.hostname), (route) => route.abort());
    await context.routeWebSocket(/peerjs/, (ws) => ws.send(JSON.stringify({ type: "OPEN" })));
    await use(context);
  },
});
export { expect };

export const PASSWORD = "secret1";
export const PIN = "1234";

// Crée une partie de 6 joueurs (J1 à J6) avec le scénario 7, comme le MJ le ferait. Finit dans la salle de jeu.
export async function createGame(page) {
  await page.goto("/jeu/#/nouvelle");
  await page.getByRole("button", { name: "Charger un scénario…" }).click();
  await page.getByRole("button", { name: "Choisir 7. Huis clos (6 joueurs)" }).click();
  for (let i = 1; i <= 6; i++) await page.getByLabel(`Nom du joueur ${i}`).fill(`J${i}`);
  await page.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Encore une fois").fill(PASSWORD);
  await page.getByRole("button", { name: "Lancer la partie" }).click();
  await expect(page.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeVisible();
}

const tapPin = async (page, pin) => { for (const d of pin) await page.getByRole("button", { name: d, exact: true }).click(); };

// Le joueur choisit son PIN (première fois) ou le tape (ensuite), puis arrive sur son écran.
export async function enterAs(page, name, { first = false } = {}) {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await tapPin(page, PIN);
  if (first) await tapPin(page, PIN);
  await expect(page.getByRole("navigation", { name: "Menu du joueur" })).toBeVisible();
}

export async function openGm(page) {
  await page.evaluate(() => { window.location.hash = "#/mj"; });
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Ouvrir le tableau" }).click();
  await expect(page.getByRole("heading", { name: /Tableau du MJ/ })).toBeVisible();
}
