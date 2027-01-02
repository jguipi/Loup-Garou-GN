import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { loadSavedGame, createHostStore } from "./game/store.js";
import { startHost } from "./game/sync.js";
import { requestPersistence } from "./game/db.js";
import { parseRoles, parseScenarios } from "./game/rules.js";
import { nextBell } from "./game/engine.js";
import { autoDue, autoResolve, autoSkip } from "./game/auto.js";
import { Loading } from "./views/shared.jsx";
import { gameRecord, syncGame } from "./game/leaderboard.js";

// Un appareil « hôte » garde la partie dans son navigateur et accepte le MJ à distance.
const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }) {
  const [host, setHost] = useState(undefined); // undefined = chargement, null = pas de partie
  const [roles, setRoles] = useState({});
  const [scenarios, setScenarios] = useState([]);
  const [sync, setSync] = useState(null);
  const [autoError, setAutoError] = useState(null); // résolution automatique qui a planté : montrée dans la salle
  const failed = useRef(null); // la cloche qui a planté n'est pas retentée chaque seconde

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
  // Un seul onglet à la fois (verrou du navigateur) : deux minuteurs sur la même cloche donneraient deux résolutions différentes.
  useEffect(() => {
    if (!host) return undefined;
    failed.current = null;
    setAutoError(null);
    const tick = () => {
      const state = host.getState();
      if (!autoDue(state) || failed.current === nextBell(state).id) return;
      try { host.replace(autoResolve(state)); } catch (e) { failed.current = nextBell(state).id; setAutoError(e.message || String(e)); console.error("Résolution automatique impossible", e); }
    };
    let timer, release;
    const stop = new AbortController();
    const start = () => { timer = setInterval(tick, 1000); return new Promise((resolve) => { release = resolve; }); };
    if (navigator.locks) navigator.locks.request("lgn-auto", { signal: stop.signal }, start).catch(() => {});
    else start();
    return () => { stop.abort(); clearInterval(timer); release?.(); };
  }, [host]);

  const value = useMemo(() => ({
    host, roles, scenarios, sync, autoError,
    retryAuto() { failed.current = null; setAutoError(null); },
    skipAuto() { failed.current = null; setAutoError(null); host.replace(autoSkip(host.getState())); },
    startNewGame(state) { const store = createHostStore(state); requestPersistence(); setHost(store); return store; },
    replaceGame(state) { setHost(createHostStore(state)); },
  }), [host, roles, scenarios, sync, autoError]);

  if (host === undefined) return <Loading />;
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
