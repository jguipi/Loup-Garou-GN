// Petit store observable. Deux versions avec la même forme : celle de l'ordinateur partagé (hôte)
// et celle de l'appareil du MJ (copie distante). Les vues ne voient pas la différence.
import { useSyncExternalStore } from "react";
import { apply, GameError } from "./engine.js";
import { kvGet, kvPut } from "./db.js";

const STATE_KEY = "game";
const REPLICA_KEY = "replica";

export async function loadSavedGame() { return (await kvGet(STATE_KEY)) || null; }
export async function loadReplica() {
  const state = await kvGet(REPLICA_KEY);
  return state ? { state, savedAt: await kvGet(REPLICA_KEY + "-at") } : null;
}

function observable(initial) {
  let state = initial;
  const subs = new Set();
  return {
    getState: () => state,
    set(next) { state = next; subs.forEach((fn) => fn()); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

export function createHostStore(initial) {
  const base = observable(initial);
  let writing = Promise.resolve();
  // Plusieurs onglets du même navigateur (salle + tableau du MJ) partagent la partie : chaque changement est diffusé aux autres.
  const tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("lgn-game");
  tabs?.unref?.();
  if (tabs) tabs.onmessage = ({ data }) => { if (data?.config?.code === initial.config.code) base.set(data); };
  const share = (state) => tabs?.postMessage(state);
  const persist = (state) => { writing = writing.then(() => kvPut(STATE_KEY, state)).catch((e) => console.error("Sauvegarde impossible", e)); return writing; };
  persist(initial);
  return {
    ...base,
    kind: "host",
    // Applique une commande, sauvegarde, puis prévient les vues. Jette GameError si la règle refuse.
    async dispatch(cmd) {
      const next = apply(base.getState(), cmd);
      base.set(next);
      share(next);
      await persist(next);
      return next;
    },
    replace(next) { base.set(next); share(next); return persist(next); },
  };
}

// Copie côté MJ : reçoit les états de l'hôte et envoie les commandes.
export function createRemoteStore(send) {
  const base = observable(null);
  const pending = new Map();
  return {
    ...base,
    kind: "remote",
    receive(state) { base.set(state); kvPut(REPLICA_KEY, state).then(() => kvPut(REPLICA_KEY + "-at", new Date().toISOString())).catch(() => {}); },
    result({ id, ok, error }) { const p = pending.get(id); pending.delete(id); if (p) ok ? p.resolve() : p.reject(new GameError(error)); },
    dispatch(cmd) {
      return new Promise((resolve, reject) => {
        const id = crypto.randomUUID();
        pending.set(id, { resolve, reject });
        if (!send({ type: "cmd", id, cmd })) { pending.delete(id); reject(new GameError("Pas de connexion à l'ordinateur partagé.")); }
        setTimeout(() => { if (pending.delete(id)) reject(new GameError("Pas de réponse de l'ordinateur partagé.")); }, 8000);
      });
    },
  };
}

export const useGame = (store) => useSyncExternalStore(store.subscribe, store.getState);
