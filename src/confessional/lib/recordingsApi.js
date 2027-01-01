// Clips et prénoms dans IndexedDB (GitHub Pages n'a pas de serveur). Mêmes noms de fonctions qu'avant.
import { allClipRecords, clearClipStore, deleteClip, getClipRecord, putClip } from "../../game/db.js";

export function safeFolderName(name) {
  const cleaned = name.normalize("NFKC").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "").trim();
  const safeName = cleaned || "Confessional";
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(safeName) ? `${safeName}-` : safeName;
}

const publicClip = ({ blob, ...clip }) => clip;

export async function listClips() {
  return (await allClipRecords()).map(publicClip).sort((a, b) => b.createdAt - a.createdAt);
}

// meta : { playerId, manche, context } pour les confessions en jeu.
export async function saveClip(name, blob, meta = null) {
  if (!blob?.size) throw new Error("Le clip est vide.");
  const folderName = safeFolderName(name);
  const extension = (blob.type || "").includes("mp4") ? "mp4" : "webm";
  const createdAt = Date.now();
  const fileName = `clip-${createdAt}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  const record = { id: `${folderName}/${fileName}`, name: folderName, folderName, fileName, createdAt, size: blob.size, meta, blob };
  await putClip(record);
  return publicClip(record);
}

export async function getClipFile(clip) {
  const record = await getClipRecord(`${clip.folderName}/${clip.fileName}`);
  if (!record) throw new Error("Clip introuvable.");
  return record.blob;
}

export const removeClip = (clip) => deleteClip(`${clip.folderName}/${clip.fileName}`);
export const clearClips = () => clearClipStore();

const NAMES_KEY = "confessionnal-names";
export async function listNames() {
  try {
    const names = JSON.parse(localStorage.getItem(NAMES_KEY) || "[]");
    return Array.isArray(names) ? names.filter((n) => typeof n === "string") : [];
  } catch { return []; }
}
export async function saveNames(names) {
  const merged = [];
  for (const name of [...(await listNames()), ...names]) {
    const clean = String(name).trim().slice(0, 48);
    if (clean && !merged.some((m) => m.toLocaleLowerCase("fr") === clean.toLocaleLowerCase("fr"))) merged.push(clean);
  }
  localStorage.setItem(NAMES_KEY, JSON.stringify(merged.slice(0, 500)));
  return merged;
}
