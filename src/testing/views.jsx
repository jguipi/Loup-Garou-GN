// Monte une vue sur un vrai store hôte posé sur la fausse base locale. Le moteur n'est jamais simulé.
// Seules frontières simulées : la base (fakeDb), fetch (lit public/) et PeerJS (à simuler avec vi.mock("peerjs") dans le test).
//
//   const { host, app } = await mountView(() => import("./Room.jsx"), { players: [...] });
//
// `loadView` doit être écrit dans le test : l'import dynamique donne alors des modules neufs après freshApp.
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { assert, vi } from "vitest";
import { freshApp, settled, stubBrowserStorage } from "./fakeDb.js";

export const PLAYERS = [
  { name: "Alice", role: "Voyante" }, { name: "Bob", role: "Salvateur" }, { name: "Carl", role: "Reclus" },
  { name: "Dana", role: "Cupidon" }, { name: "Eve", role: "Loup simple" }, { name: "Félix", role: "Loup simple" },
];

// `players: null` : aucune partie sauvegardée (Setup, écran de la maison sans code).
export async function mountView(loadView, { players = PLAYERS, config = {}, prepare } = {}) {
  stubBrowserStorage();
  // classement.json : toujours vide ici, pour que les tests ne dépendent pas des vraies parties publiées.
  vi.stubGlobal("fetch", async (url) => ({ text: async () => String(url).endsWith("classement.json") ? '{"version":1,"games":[]}' : readFileSync(resolve("public", String(url).split("/").pop()), "utf8") }));
  const app = await freshApp();
  if (players) {
    const seed = app.store.createHostStore(app.engine.newState({ code: "ABCD", gm: {}, bells: [], ballots: 2, players, ...config }));
    if (prepare) await prepare(seed, app);
    await settled(seed);
  }
  const { SessionProvider, useSession } = await import("../session.jsx");
  const View = (await loadView()).default;
  let session;
  const Probe = () => { session = useSession(); return null; };
  const result = render(<SessionProvider><Probe /><View /></SessionProvider>);
  await waitFor(() => assert.ok((session?.host || !players) && Object.keys(session.roles).length && session.scenarios.length));
  return { ...result, app, session: () => session, host: session.host || null };
}

// Vérification d'accessibilité automatique (axe). Le contraste est ignoré : jsdom ne calcule pas les styles.
// `disable` : autres règles à ignorer (ex. "heading-order", bonne pratique liée au CSS des titres du tableau du MJ).
export async function assertAccessible(container, { disable = [] } = {}) {
  const rules = Object.fromEntries(["color-contrast", ...disable].map((id) => [id, { enabled: false }]));
  const { violations } = await axe.run(container, { rules });
  assert.deepStrictEqual(violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target).join(" ")})`), []);
}
