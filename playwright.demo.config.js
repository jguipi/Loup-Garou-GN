import { defineConfig } from "@playwright/test";

// Démo à regarder : parties complètes (avec et sans MJ) jouées dans de vraies fenêtres, une par écran (salle, MJ, écran de la maison).
// Lancer : npm run demo. Espace (ou le bouton « Pause » de chaque fenêtre) met en pause. Réglages : voir e2e/demo/demo.js.
export default defineConfig({
  testDir: "e2e/demo",
  timeout: 0,
  retries: 0,
  expect: { timeout: 10000 }, // sans limite, un geste raté figerait la démo sans un mot
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173",
    serviceWorkers: "block",
    headless: !!process.env.DEMO_HEADLESS,
    actionTimeout: 10000,
    viewport: null, // la fenêtre garde sa taille, on la place nous-mêmes
    permissions: ["camera", "microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: { command: "npm run build && npm run preview -- --strictPort", url: "http://localhost:4173/jeu/", reuseExistingServer: true, timeout: 120000 },
});
