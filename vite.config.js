import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base './' : marche sous /Loup-Garou-GN/ sur GitHub Pages et en local.
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    // En dev, "/" n'a pas d'index.html à la racine du projet : on sert celui des règles (public/index.html).
    { name: "regles-a-la-racine", configureServer(server) { server.middlewares.use((req, _res, next) => { if (req.url === "/") req.url = "/index.html"; next(); }); } },
  ],
  // Le site s'ouvre sur les règles (public/index.html). L'app de jeu est une 2e page : /jeu/.
  build: { rollupOptions: { input: { jeu: "jeu/index.html" } } },
  // Tests à côté du code (src/**/*.test.js). `npm test` échoue (et la CI avec) si la couverture passe sous un seuil.
  test: {
    include: ["src/**/*.test.{js,jsx}"],
    coverage: { provider: "v8", include: ["src/**/*.{js,jsx}"], exclude: ["src/**/*.test.{js,jsx}"], reporter: ["text"],
      // Ne baisse jamais : on peut monter un seuil, jamais le baisser. Seul endroit où ils sont réglés.
      thresholds: {
        "src/game/**": { lines: 90, branches: 80 },
        "src/views/**": { lines: 70 },
      },
    },
  },
  server: { host: "0.0.0.0", port: 5173 },
  preview: { host: "0.0.0.0", port: 4173 },
});
