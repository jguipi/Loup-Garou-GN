// Fausse base locale pour les tests : une IndexedDB en mémoire à la place de celle du navigateur.
// db.js garde sa connexion dans une variable de module, donc chaque "app" repart de modules neufs.
//
//   const app = await freshApp();               // base vide + modules neufs
//   const app2 = await freshApp({ keep: true });  // "redémarrage" : mêmes données, modules neufs
//   const store = app.store.createHostStore(app.engine.newState({...}));
//
// Utilise toujours app.engine / app.store : un import statique donnerait une autre classe GameError.
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";

export async function freshApp({ keep = false } = {}) {
  if (!keep || !globalThis.indexedDB) globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  const [db, store, engine, cleanup, backup] = await Promise.all([
    import("../game/db.js"), import("../game/store.js"), import("../game/engine.js"),
    import("../game/cleanup.js"), import("../game/backup.js"),
  ]);
  return { db, store, engine, cleanup, backup };
}

// localStorage et sessionStorage minimaux (l'environnement de test est Node).
export function stubBrowserStorage() {
  const make = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; } }; };
  vi.stubGlobal("localStorage", make());
  vi.stubGlobal("sessionStorage", make());
}

// Laisse les écritures en attente du store hôte se terminer.
export const settled = (store) => store.replace(store.getState());
