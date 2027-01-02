import { defineConfig } from "@playwright/test";

// Parcours de bout en bout : Chromium seulement, contre l'app construite (vite preview).
// Lancer : npm run test:e2e (construit l'app, puis joue les parcours).
export default defineConfig({
  testDir: "e2e",
  testIgnore: "**/demo/**", // la démo à regarder a sa propre config (npm run demo)
  retries: 1, // un test qui échoue est rejoué une fois
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    permissions: ["camera", "microphone"],
    // Fausse caméra et faux micro du navigateur : aucun appareil requis.
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: { command: "npm run build && npm run preview -- --strictPort", url: "http://localhost:4173/jeu/", reuseExistingServer: !process.env.CI, timeout: 120000 },
});
