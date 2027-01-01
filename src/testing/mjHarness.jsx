// Monte une vue du MJ dans la vraie SessionProvider, sur une fausse base locale.
// Les règles (game.md, scenarios.md) sont lues dans public/ à la place du réseau.
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, vi } from "vitest";
import axe from "axe-core";
import { freshApp, stubBrowserStorage } from "./fakeDb.js";

const publicFile = (name) => readFileSync(join(process.cwd(), "public", name), "utf8");

// `load` : () => import("../views/Xxx.jsx"). `state` : partie déjà sauvegardée, ou (engine) => partie (sinon aucune).
export async function mountView(load, { state, hash = "#/" } = {}) {
  const app = await freshApp();
  stubBrowserStorage();
  window.location.hash = hash;
  vi.stubGlobal("fetch", async (url) => ({ text: async () => publicFile(String(url).split("/").pop()) }));
  const saved = typeof state === "function" ? await state(app.engine) : state;
  if (saved) await app.store.createHostStore(saved).replace(saved);
  // Frontière réseau : aucune liaison PeerJS dans les tests de vues (la liaison a ses propres tests).
  const offline = { status: { get: () => "hors ligne", subscribe: () => () => {} }, stop() {} };
  vi.doMock("../game/sync.js", () => ({ startHost: () => offline, connectGm: () => ({ ...offline, store: null }), connectScreen: () => ({ ...offline, store: null }) }));
  const { SessionProvider } = await import("../session.jsx");
  const View = (await load()).default;
  const user = userEvent.setup();
  const view = render(<SessionProvider><View /></SessionProvider>);
  await waitFor(() => expect(view.queryByText("Chargement…")).toBeNull());
  await act(() => new Promise((r) => setTimeout(r, 0))); // laisse finir la lecture de game.md et scenarios.md
  return { app, user, ...view };
}

// Vérification d'accessibilité automatique (axe). Le contraste n'est pas mesurable dans jsdom.
// "heading-order" est une bonne pratique de mise en page (h3 sous h1), pas une règle WCAG : le CSS fixe la taille des titres.
export async function a11yViolations(container) {
  const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false }, "heading-order": { enabled: false } } });
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

export const GM_PASSWORD = "secret";

// Ouvre le tableau du MJ (mot de passe) puis, si demandé, un onglet.
export async function openGm(user, tab) {
  const { screen } = await import("@testing-library/react");
  await user.type(await screen.findByLabelText("Mot de passe"), GM_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Ouvrir le tableau" }));
  await screen.findByRole("heading", { level: 1, name: /Tableau du MJ/ });
  if (tab) await user.click(screen.getByRole("button", { name: tab }));
}
