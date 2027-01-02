import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { loadSavedGame, createHostStore } from "./game/store.js";
import { startHost } from "./game/sync.js";
import { requestPersistence } from "./game/db.js";
import { parseRoles, parseScenarios } from "./game/rules.js";
import { nextBell } from "./game/engine.js";
import { autoDue, autoResolve } from "./game/auto.js";
import { gameRecord, syncGame } from "./game/leaderboard.js";

// Un appareil « hôte » garde la partie dans son navigateur et accepte le MJ à distance.
const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }) {
  const [host, setHost] = useState(undefined); // undefined = chargement, null = pas de partie
  const [roles, setRoles] = useState({});
  const [scenarios, setScenarios] = useState([]);
  const [sync, setSync] = useState(null);

  useEffect(() => {
    loadSavedGame().then((saved) => setHost(saved ? createHostStore(saved) : null));
    fetch("../game.md").then((r) => r.text()).then((text) => setRoles(parseRoles(text))).catch(() => {});
    fetch("../scenarios.md").then((r) => r.text()).then((text) => setScenarios(parseScenarios(text))).catch(() => {});
  }, []);

  // Écoute le MJ à distance tant que la partie existe.
  useEffect(() => {
    if (!host) return undefined;
    const link = startHost(host);
    setSync(link);
    return () => link.stop();
  }, [host]);

  // Classement : à la fin de la partie (ou si elle est rouverte), met à jour la ligne de cette partie.
  useEffect(() => {
    if (!host) return undefined;
    let had = false;
    const update = () => {
      const state = host.getState(), has = !!gameRecord(state);
      if (has || had) syncGame(state).catch((e) => console.error("Classement impossible", e));
      had = has;
    };
    update();
    return host.subscribe(update);
  }, [host]);

  // Partie sans MJ (bêta) : l'ordinateur partagé sonne et résout les cloches, même si la salle n'est pas ouverte.
  useEffect(() => {
    if (!host) return undefined;
    let failed = null; // une cloche qui plante n'est pas retentée chaque seconde
    const timer = setInterval(() => {
      const state = host.getState();
      if (!autoDue(state) || failed === nextBell(state).id) return;
      try { host.replace(autoResolve(state)); } catch (e) { failed = nextBell(state).id; console.error("Résolution automatique impossible", e); }
    }, 1000);
    return () => clearInterval(timer);
  }, [host]);

  const value = useMemo(() => ({
    host, roles, scenarios, sync,
    startNewGame(state) { const store = createHostStore(state); requestPersistence(); setHost(store); return store; },
    replaceGame(state) { setHost(createHostStore(state)); },
  }), [host, roles, scenarios, sync]);

  if (host === undefined) return <p className="game-loading">Chargement…</p>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useStatus(sync) {
  return useSyncExternalStore(sync?.status.subscribe || (() => () => {}), sync?.status.get || (() => "hors ligne"));
}

// Horloge qui se met à jour chaque seconde.
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export function go(hash) { window.location.hash = hash; }

export function useHash() {
  const [hash, setHash] = useState(window.location.hash || "#/");
  useEffect(() => { const on = () => setHash(window.location.hash || "#/"); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  return hash;
}
