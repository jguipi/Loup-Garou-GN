// Effacement des données d'une partie sur cet ordinateur, avec garde-fous contre la perte de vidéos jamais exportées.
import { kvDelete, kvGet, kvPut, clearClipStore } from "./db.js";

const EXPORT_KEY = "last-export";
const clipId = (clip) => `${clip.folderName}/${clip.fileName}`;

export const loadLastExport = () => kvGet(EXPORT_KEY);
export const recordExport = (clips) => kvPut(EXPORT_KEY, { at: new Date().toISOString(), ids: clips.map(clipId) });

// Vidéos présentes qui ne figurent dans aucun export.
export function unexportedClips(clips, lastExport) {
  const done = new Set(lastExport?.ids || []);
  return clips.filter((clip) => !done.has(clipId(clip)));
}

export const wipeVideos = async () => { await clearClipStore(); };

// Tout effacer : partie, copie de secours, vidéos, réglages locaux. Recharge l'app ensuite.
export async function wipeEverything() {
  await clearClipStore();
  for (const key of ["game", "replica", "replica-at", EXPORT_KEY]) await kvDelete(key);
  for (const key of ["screen-code", "confessionnal-names", "publish-repo"]) localStorage.removeItem(key);
  sessionStorage.clear();
}
