// Sauvegarde et reprise par fichier. Les clips se sauvent à part avec le paquet ZIP du confessionnal.
export function downloadFile(contents, type, filename) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBackup(state, label = "sauvegarde") {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  downloadFile(JSON.stringify(state, null, 2), "application/json", `nuit-des-secrets-${label}-${stamp}.json`);
}

export async function readBackup(file) {
  const notBackup = new Error("Ce fichier n'est pas une sauvegarde de partie.");
  let state;
  try { state = JSON.parse(await file.text()); } catch { throw notBackup; }
  if (state?.version !== 2 || !Array.isArray(state.players) || !Array.isArray(state.events) || !state.config?.code) throw notBackup;
  return state;
}
