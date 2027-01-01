import React, { useEffect, useState } from "react";
import Recorder from "./Recorder.jsx";
import { clearClips, getClipFile, listClips, listNames, removeClip, safeFolderName, saveClip, saveNames } from "./lib/recordingsApi.js";
import { createClipsArchive } from "./lib/zip.js";
import "./styles.css";

const DEFAULT_NAME = "Confessional";
const MAX_DURATION = 30;
const DELETE_WINDOW = 15_000;
const IDLE_TIMEOUT = 20_000;
const THEMES = { loup: "🐺 Loup-garou", halloween: "🎃 Halloween", sombre: "🌑 Sombre", clair: "☀️ Clair" };
const THEME_KEY = "confessional-theme";

// Page libre du confessionnal : on choisit un prénom, on filme, on télécharge le paquet IA.
export default function Confessional() {
  const [names, setNames] = useState([]);
  const [selectedName, setSelectedName] = useState("");
  const [pickerName, setPickerName] = useState("");
  const [newName, setNewName] = useState("");
  const [picking, setPicking] = useState(true);
  const [clips, setClips] = useState([]);
  const [lastSaved, setLastSaved] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const [montageUrl, setMontageUrl] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState(() => (localStorage.getItem(THEME_KEY) in THEMES ? localStorage.getItem(THEME_KEY) : "loup"));
  const currentName = selectedName.trim() || DEFAULT_NAME;

  // Le thème est posé sur <html> et gardé dans ce navigateur. Retiré en quittant la page.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    return () => { delete document.documentElement.dataset.theme; };
  }, [theme]);

  useEffect(() => { listNames().then(setNames); listClips().then(setClips); }, []);

  useEffect(() => {
    if (!lastSaved) return undefined;
    const id = window.setInterval(() => setRemaining(Math.max(0, (lastSaved.expiresAt - Date.now()) / 1000)), 200);
    return () => window.clearInterval(id);
  }, [lastSaved]);

  // Retour au choix du prénom après 20 s sans rien toucher.
  useEffect(() => {
    if (picking) return undefined;
    let timeout = window.setTimeout(() => backToPicker("La sélection a été réinitialisée après 20 secondes d’inactivité."), IDLE_TIMEOUT);
    const reset = () => { window.clearTimeout(timeout); timeout = window.setTimeout(() => backToPicker("La sélection a été réinitialisée après 20 secondes d’inactivité."), IDLE_TIMEOUT); };
    const events = ["pointerdown", "keydown", "input", "change"];
    events.forEach((name) => window.addEventListener(name, reset));
    return () => { window.clearTimeout(timeout); events.forEach((name) => window.removeEventListener(name, reset)); };
  }, [picking]);

  useEffect(() => () => montageUrl && URL.revokeObjectURL(montageUrl), [montageUrl]);

  function backToPicker(text = "") {
    setSelectedName(""); setPickerName(""); setNewName(""); setMessage(text); setPicking(true);
  }

  async function addName(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const merged = await saveNames([name]);
    setNames(merged);
    setPickerName(merged.find((n) => n.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr")) || name);
    setNewName("");
  }

  async function keep(blob) {
    const clip = await saveClip(currentName, blob);
    setClips((current) => [clip, ...current]);
    setLastSaved({ clip, expiresAt: Date.now() + DELETE_WINDOW });
    setRemaining(DELETE_WINDOW / 1000);
    return clip;
  }

  async function deleteRecent() {
    if (!lastSaved || Date.now() > lastSaved.expiresAt) return;
    await removeClip(lastSaved.clip);
    setClips((current) => current.filter((c) => c.fileName !== lastSaved.clip.fileName || c.folderName !== lastSaved.clip.folderName));
    setLastSaved(null);
    setMessage("Le clip a été supprimé.");
  }

  async function exportPackage() {
    setBusy(true);
    try {
      const hydrated = await Promise.all(clips.map(async (clip) => ({ ...clip, file: await getClipFile(clip) })));
      const url = URL.createObjectURL(await createClipsArchive(hydrated));
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "confessionnal-clips.zip"; anchor.click();
      URL.revokeObjectURL(url);
      setMessage("Le paquet de clips est prêt à envoyer au service de montage IA.");
    } catch { setMessage("Impossible de préparer le paquet de clips."); } finally { setBusy(false); }
  }

  async function handleClear() {
    if (!window.confirm("Supprimer tous les clips de ce navigateur ?")) return;
    await clearClips();
    setClips([]); setLastSaved(null); setMessage("Les vidéos ont été supprimées.");
  }

  const topActions = (
    <div className="topbar-actions">
      <select className="theme-select" value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Thème">
        {Object.entries(THEMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <span className="local-badge"><span className="status-dot" /> local</span>
    </div>
  );

  if (picking) {
    return (
      <main className="picker-shell">
        <header className="topbar">
          <a className="wordmark" href="#/" aria-label="Accueil">confession<span>nal</span></a>
          {topActions}
        </header>
        <section className="identity-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
          <p className="eyebrow">AVANT DE COMMENCER</p>
          <h1 id="picker-title">C’est qui ?</h1>
          <p className="picker-subtitle">Choisis ton prénom avant d’ouvrir le confessionnal.</p>
          <div className="name-pills" role="radiogroup" aria-label="Ton prénom">
            {[DEFAULT_NAME, ...names.filter((n) => n.toLocaleLowerCase("fr") !== DEFAULT_NAME.toLowerCase())].map((name) => (
              <label className={`name-pill ${pickerName === name ? "is-selected" : ""}`} key={name}>
                <input type="radio" name="guest-name" value={name} checked={pickerName === name} onChange={() => setPickerName(name)} />
                <span>{name}{name === DEFAULT_NAME ? " · par défaut" : ""}</span>
              </label>
            ))}
          </div>
          <form className="add-name" onSubmit={addName}>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ajouter un prénom" aria-label="Ajouter un prénom" maxLength={48} />
            <button type="submit" className="text-button" disabled={!newName.trim()}>Ajouter</button>
          </form>
          {message && <p className="message" role="status">{message}</p>}
          <button className="primary-button picker-continue" disabled={!pickerName} onClick={() => { setSelectedName(pickerName); setPicking(false); setMessage(""); }}>Continuer</button>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="#/" aria-label="Accueil">confession<span>nal</span></a>
        {topActions}
      </header>
      <section className="main-panel">
        <div className="current-user-bar">
          <div><span>EN TRAIN DE FILMER</span><strong>{currentName}</strong></div>
          <button className="text-button" onClick={() => backToPicker()}>Changer de prénom</button>
        </div>
        <Recorder name={currentName} maxSeconds={MAX_DURATION} onSave={keep}>
          <div className="save-location"><span className="folder-icon">↳</span> Clips gardés dans ce navigateur : <strong>{safeFolderName(currentName)}</strong></div>
          {lastSaved && remaining > 0 && (
            <div className="undo-row" role="status">
              <span>Clip gardé · suppression possible {Math.ceil(remaining)} s</span>
              <button className="undo-button" onClick={deleteRecent}>Annuler</button>
            </div>
          )}
        </Recorder>
        {message && <p className="message" role="status">{message}</p>}
        <details className="night-panel">
          <summary className="night-count"><span className="count-number">{String(clips.length).padStart(2, "0")}</span><span>clip{clips.length === 1 ? "" : "s"} · montage de la soirée</span><span className="disclosure-arrow">⌄</span></summary>
          <div className="night-actions">
            <button className="secondary-button" onClick={exportPackage} disabled={!clips.length || busy}>{busy ? "Préparation…" : "Télécharger le paquet IA"}</button>
            <label className="import-button">Importer le montage<input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (montageUrl) URL.revokeObjectURL(montageUrl); setMontageUrl(URL.createObjectURL(f)); } }} /></label>
          </div>
          <p className="privacy-note">Tous les clips gardés sont inclus dans le paquet. Rien n’est envoyé automatiquement.</p>
          {montageUrl && <video className="montage-preview" src={montageUrl} controls playsInline />}
          {clips.length > 0 && <button className="clear-button" onClick={handleClear}>Vider les clips</button>}
        </details>
      </section>
    </main>
  );
}
