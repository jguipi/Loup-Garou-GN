import { test, expect, createGame, enterAs, openGm } from "./fixtures.js";

test("créer une partie avec un scénario, entrer son PIN et découvrir son rôle", async ({ page }) => {
  await createGame(page);
  await expect(page.getByText(/MJ : en ligne/)).toBeVisible(); // PeerJS simulé
  await expect(page.getByRole("button", { name: /^J\d/ })).toHaveCount(6);

  await enterAs(page, "J1", { first: true });
  await expect(page.getByText("Personne ne doit regarder ton écran.")).toBeVisible();
  await page.getByRole("button", { name: /Découvrir mon rôle/ }).click();
  await expect(page.getByText("TON RÔLE SECRET")).toBeVisible();
  await expect(page.getByText(/Ton camp :/)).toBeVisible();

  // Retour à la liste, puis mauvais PIN refusé.
  await page.getByRole("button", { name: /Quitter/ }).click();
  await page.getByRole("button", { name: /^J1/ }).click();
  for (const d of "9999") await page.getByRole("button", { name: d, exact: true }).click();
  await expect(page.getByText("PIN incorrect.")).toBeVisible();
});

test("voter", async ({ page }) => {
  await createGame(page);
  await enterAs(page, "J1", { first: true });
  await page.getByRole("button", { name: "Voter", exact: true }).click();
  await expect(page.getByText(/Bulletins restants/)).toBeVisible();
  await page.getByRole("button", { name: "Voter J2" }).click();
  await expect(page.getByText("Tes votes : J2")).toBeVisible();
});

test("sonner la cloche et résoudre la manche", async ({ page }) => {
  await createGame(page);
  await enterAs(page, "J1", { first: true });
  await page.getByRole("button", { name: "Voter", exact: true }).click();
  await page.getByRole("button", { name: "Voter J2" }).click();
  await expect(page.getByText("Tes votes : J2")).toBeVisible();

  await openGm(page);
  await page.getByRole("button", { name: "Résolution" }).click();
  const download = page.waitForEvent("download"); // la cloche télécharge une sauvegarde
  await page.getByRole("button", { name: /Sonner la cloche/ }).click();
  await download;
  await expect(page.getByRole("button", { name: /^Ouvrir Manche 2/ })).toBeVisible();

  await page.getByRole("button", { name: "Le plus voté perd 1 vie" }).click();
  await expect(page.getByText(/−1 vie : J2/)).toBeVisible();

  // La salle de jeu montre que la manche est en résolution.
  await page.evaluate(() => { window.location.hash = "#/salle"; });
  await expect(page.getByText("Le MJ résout la manche")).toBeVisible();
});

test("confession avec la fausse caméra", async ({ page }) => {
  await createGame(page);
  await enterAs(page, "J1", { first: true });
  await page.getByRole("button", { name: "Confession", exact: true }).click();
  await page.getByRole("button", { name: "Commencer" }).click();
  await expect(page.getByText("EN DIRECT")).toBeVisible();
  // le compte à rebours bouge : la caméra enregistre vraiment
  const timer = page.locator(".timer");
  const start = await timer.textContent();
  await expect(timer).not.toHaveText(start);
  await page.getByRole("button", { name: "Terminer" }).click();
  await page.getByRole("button", { name: "Garder pour J1" }).click();
  await expect(page.getByText("Confession gardée. Merci !")).toBeVisible();
});
