import React from "react";
import { createRoot } from "react-dom/client";
import { SessionProvider, useHash } from "./session.jsx";
import Home from "./views/Home.jsx";
import Setup from "./views/Setup.jsx";
import Room from "./views/Room.jsx";
import Gm from "./views/Gm.jsx";
import Screen from "./views/Screen.jsx";
import Leaderboard from "./views/Leaderboard.jsx";
import Confessional from "./confessional/Confessional.jsx";
import "./game.css";

const ROUTES = { "#/": Home, "#/nouvelle": Setup, "#/salle": Room, "#/mj": Gm, "#/ecran": Screen, "#/classement": Leaderboard, "#/confessionnal": Confessional };

function App() {
  const View = ROUTES[useHash()] || Home;
  return <View />;
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {}));
}

createRoot(document.getElementById("root")).render(
  <SessionProvider><App /></SessionProvider>,
);
