// Outils pour les tests du tableau du MJ : mot de passe connu, entrée, onglet.
import { screen } from "@testing-library/react";
import { hashSecret } from "../game/crypto.js";

export const GM_PASSWORD = "secret";
export const gmConfig = async () => ({ gm: await hashSecret(GM_PASSWORD) });
export const HEADING_ORDER = { disable: ["heading-order"] }; // h3 sous h1 : le CSS du tableau fixe la taille des titres.

// Ouvre le tableau du MJ (mot de passe) puis, si demandé, un onglet.
export async function openGm(user, tab) {
  await user.type(await screen.findByLabelText("Mot de passe"), GM_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Ouvrir le tableau" }));
  await screen.findByRole("heading", { level: 1, name: /Tableau du MJ/ });
  if (tab) await user.click(screen.getByRole("button", { name: tab }));
}
