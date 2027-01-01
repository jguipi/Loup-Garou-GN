// IndexedDB : l'état de la partie et les clips vidéo. Sans serveur, tout reste dans ce navigateur.
const DB_NAME = "nuit-des-secrets";

let dbPromise;
function open() {
  dbPromise ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("kv");
      request.result.createObjectStore("clips", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function tx(store, mode, run) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = run(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const kvGet = (key) => tx("kv", "readonly", (s) => s.get(key));
export const kvPut = (key, value) => tx("kv", "readwrite", (s) => s.put(value, key));
export const kvDelete = (key) => tx("kv", "readwrite", (s) => s.delete(key));

export const putClip = (clip) => tx("clips", "readwrite", (s) => s.put(clip));
export const getClipRecord = (id) => tx("clips", "readonly", (s) => s.get(id));
export const deleteClip = (id) => tx("clips", "readwrite", (s) => s.delete(id));
export const clearClipStore = () => tx("clips", "readwrite", (s) => s.clear());
export const allClipRecords = () => tx("clips", "readonly", (s) => s.getAll());

export async function requestPersistence() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
