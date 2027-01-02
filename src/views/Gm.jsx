import React, { useEffect, useMemo, useState } from "react";
import { useSession, useNow, useStatus, go } from "../session.jsx";
import { useGame } from "../game/store.js";
import { connectGm } from "../game/sync.js";
import { verifySecret } from "../game/crypto.js";
import {
  announcements, confessionsOf, isActive, liveEvents, lives, nextBell, rumors, timeline, vif, voters, winCheck,
} from "../game/engine.js";
import { KINDS, PHASES, RESULTS, SOLO_ROLES, powersOf } from "../game/rules.js";
import { highlights, recapFile } from "../game/recap.js";
import { downloadBackup, downloadFile } from "../game/backup.js";
import { getClipFile, listClips } from "../confessional/lib/recordingsApi.js";
import { montageManifest, montageReadme } from "../game/montage.js";
import { loadLastExport, recordExport, unexportedClips, wipeEverything, wipeVideos } from "../game/cleanup.js";
import { clearRecords, exportFile, gameRecord, importRecords, loadAll, publishUrl } from "../game/leaderboard.js";
import { createClipsArchive } from "../confessional/lib/zip.js";
import { Hearts, Msg, Timeline, formatClock, useAction } from "./shared.jsx";
import Resolve from "./Resolve.jsx";

export default function Gm() {
  const { host, sync } = useSession();
  const [session, setSession] = useState(null); // { store, status, remote }

  // Reconnexion automatique après un rechargement de la page (mot de passe gardé le temps de l'onglet).
  useEffect(() => {
    const saved = sessionStorage.getItem("gm-login");
    if (!saved) return;
    const { code, password } = JSON.parse(saved);
    if (host) { if (code === host.getState().config.code) setSession({ store: host, status: sync?.status, remote: false }); return; }
    const link = connectGm({ code, password });
    setSession({ store: link.store, status: link.status, remote: true, stop: link.stop });
    return () => link.stop();
  }, [host]);

  if (!session) return <Gate host={host} sync={sync} onLogin={setSession} />;
  return <Board session={session} onLogout={() => { sessionStorage.removeItem("gm-login"); session.stop?.(); setSession(null); }} />;
}

function Gate({ host, sync, onLogin }) {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (host?.getState().config.auto) { setError("Cette partie se joue sans MJ (bêta). Il n'y a pas de tableau."); return; }
    if (host) {
      if (!(await verifySecret(password, host.getState().config.gm))) { setError("Mot de passe incorrect."); return; }
      sessionStorage.setItem("gm-login", JSON.stringify({ code: host.getState().config.code, password }));
      onLogin({ store: host, status: sync?.status, remote: false });
    } else {
      const link = connectGm({ code: code.trim(), password });
      sessionStorage.setItem("gm-login", JSON.stringify({ code: code.trim(), password }));
      onLogin({ store: link.store, status: link.status, remote: true, stop: link.stop });
    }
  }
  return (
    <main className="game gate">
      <header className="bar"><h1>Tableau secret du MJ</h1><a href="#/">Accueil</a></header>
      <form className="panel" onSubmit={submit}>
        <h2>Réservé au maître du jeu</h2>
        <p className="muted">{host ? "Cet ordinateur garde la partie. Entre ton mot de passe." : "Sur cet appareil, entre le code de la partie (affiché sur l'ordinateur partagé) et ton mot de passe."}</p>
        <div className="fields">
          {!host && <label>Code de la partie<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" maxLength={4} required /></label>}
          <label>Mot de passe<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button>Ouvrir le tableau</button>
      </form>
    </main>
  );
}

function Board({ session, onLogout }) {
  const { store, remote } = session;
  const state = useGame(store);
  const link = useMemo(() => (session.status ? { status: session.status } : null), [session.status]);
  const status = useStatus(link);
  const [tab, setTab] = useState("tableau");
  if (!state) {
    return <main className="game"><p>Connexion à l'ordinateur partagé : {status}…</p>{status === "mot de passe refusé" && <button onClick={onLogout}>Retour</button>}</main>;
  }
  const TABS = [["tableau", "Tableau"], ["joueurs", "Joueurs"], ["resolution", "Résolution"], ["journal", "Journal"], ["fin", "Fin de partie"]];
  return (
    <main className="game gm">
      <header className="bar">
        <div><h1>Tableau du MJ · {PHASES[state.phase]}</h1><p className="muted">Code {state.config.code} · {remote ? `liaison : ${status}` : "cet ordinateur"} {status !== "en ligne" && remote ? "⚠️" : ""}</p></div>
        <div className="row"><a href="#/salle">Salle de jeu</a><button className="secondary" onClick={onLogout}>Verrouiller</button></div>
      </header>
      <Timeline tl={timeline(state)} />
      <WinBanner store={store} state={state} />
      <nav className="tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? "active" : "secondary"} onClick={() => setTab(k)}>{l}</button>)}</nav>
      {tab === "tableau" && <Dashboard store={store} state={state} remote={remote} />}
      {tab === "joueurs" && <Players store={store} state={state} />}
      {tab === "resolution" && <Resolve store={store} state={state} />}
      {tab === "journal" && <Journal store={store} state={state} />}
      {tab === "fin" && <End store={store} state={state} remote={remote} />}
    </main>
  );
}

// Condition de victoire atteinte : le MJ peut terminer la partie d'un clic (ou continuer à jouer). Visible sur tous les onglets.
function WinBanner({ store, state }) {
  const [run, message] = useAction(store);
  const [hidden, setHidden] = useState(false);
  const check = winCheck(state);
  if (!check.winner || hidden || state.ending || state.conclusion.winner) return null;
  const end = async () => {
    if (await run({ type: "conclude", winner: check.winner, notes: check.text })) run({ type: "endGame", message: RESULTS[check.winner], reveal: true }, "Partie terminée.");
  };
  return (
    <section className="panel">
      <p className="warn">🏁 {check.text}</p>
      <div className="row"><button onClick={end}>Terminer la partie</button><button className="secondary" onClick={() => setHidden(true)}>Continuer à jouer</button></div>
      <Msg message={message} />
    </section>
  );
}

function Dashboard({ store, state, remote }) {
  const now = useNow();
  const [run, message] = useAction(store);
  const [announce, setAnnounce] = useState("");
  const [runRumor, rumorMessage] = useAction(store);
  const told = new Set(announcements(state).map((e) => e.detail)); // rumeurs déjà publiées dans la salle
  const c = state.control;
  const bell = nextBell(state);
  const events = liveEvents(state);
  const active = state.players.filter((p) => isActive(state, p.id));
  const done = new Set(voters(state));
  const total = events.filter((e) => e.kind === "confession").length;
  const toggle = (key) => run({ type: "control", patch: { [key]: !c[key] } });
  return (
    <div>
      <section className="panel">
        <div className="chips">
          <span className="chip">{bell ? `⏳ ${c.pausedAt ? "pause · " : ""}${formatClock(new Date(bell.at) - (c.pausedAt ? new Date(c.pausedAt) : now))} · ${bell.label}` : "Plus de cloche prévue"}</span>
          {c.resolving && <span className="chip hot">Manche fermée : résous-la</span>}
        </div>
        <div className="row">
          <button className={c.voteOpen ? "active" : "secondary"} onClick={() => toggle("voteOpen")}>Vote : {c.voteOpen ? "ouvert" : "fermé"}</button>
          <button className={c.actionsOpen ? "active" : "secondary"} onClick={() => toggle("actionsOpen")}>Actions : {c.actionsOpen ? "ouvertes" : "fermées"}</button>
          <button className={c.confessionalOpen ? "active" : "secondary"} onClick={() => toggle("confessionalOpen")}>Confessionnal : {c.confessionalOpen ? "ouvert" : "fermé"}</button>
          <button className="secondary" onClick={() => run({ type: c.pausedAt ? "resume" : "pause" })}>{c.pausedAt ? "Reprendre le temps" : "Pause du temps"}</button>
          <button className="secondary" onClick={() => run({ type: "shiftBells", minutes: 5 })}>Cloches +5 min</button>
          <button className="secondary" onClick={() => run({ type: "shiftBells", minutes: -5 })}>−5 min</button>
          <label className="inline">Brouillard <input type="number" min="0" max="5" value={c.brouillard} onChange={(e) => run({ type: "control", patch: { brouillard: Number(e.target.value) } })} /></label>
        </div>
        <div className="row"><button className="secondary" onClick={() => downloadFile(recapFile(state), "text/markdown;charset=utf-8", `recap-ia-${new Date().toISOString().slice(0, 10)}.md`)}>📄 Exporter le récap pour l'IA</button><small className="muted">Les faits marquants et les surprises de la partie, prêts à donner à une IA. Marche à tout moment, même si la partie n'est pas finie.</small></div>
        <form className="row" onSubmit={async (e) => { e.preventDefault(); if (await run({ type: "announce", text: announce })) setAnnounce(""); }}>
          <input value={announce} onChange={(e) => setAnnounce(e.target.value)} placeholder="Annonce affichée dans la salle de jeu" maxLength={500} />
          <button disabled={!announce.trim()}>Publier</button>
        </form>
        <Msg message={message} />
      </section>
      <div className="columns">
        <section className="panel">
          <h2>Votes ({PHASES[state.phase]})</h2>
          <p>{done.size} / {active.length} ont voté. Pas encore : {active.filter((p) => !done.has(p.id)).map((p) => p.name).join(", ") || "personne"}</p>
          <ul className="feed">{events.filter((e) => e.kind === "vote" && e.phase === state.phase).map((e) => <li key={e.id}>{e.actorName} → {e.targetName} {e.weight > 1 && `(${e.weight})`} <button className="tiny secondary" onClick={() => run({ type: "void", ref: e.id })}>Annuler</button></li>)}</ul>
        </section>
        <section className="panel">
          <h2>Confessions : {total}</h2>
          <ul className="feed">{state.players.map((p) => { const list = confessionsOf(state, p.id); return <li key={p.id}>{p.name} : {list.length}{list.some((e) => e.data?.context === "vote") ? " (dont après un vote)" : ""}</li>; })}</ul>
          {remote && <p className="muted">Les vidéos restent sur l'ordinateur partagé.</p>}
          <h3>Notes pour le montage</h3>
          <p className="muted">Note ce qui est dit ou drôle dans chaque clip. L'IA s'en sert en priorité.</p>
          <ul className="feed">{events.filter((e) => e.kind === "confession").slice().reverse().map((e) => {
            const note = events.filter((n) => n.kind === "note" && n.data?.re === e.id).at(-1)?.detail || "";
            return (
              <li key={e.id}>
                <strong>{e.actorName}</strong> · {PHASES[e.phase]} · {new Date(e.time).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })} · {e.data.context === "vote" ? "après un vote" : "libre"}{e.data.meta?.consent === false ? " · ⛔ refuse le montage" : ""}
                <input defaultValue={note} placeholder="Ce qui se dit, le moment drôle…" maxLength={500} onBlur={(ev) => ev.target.value.trim() !== note && run({ type: "annotate", ref: e.id, text: ev.target.value })} />
              </li>
            );
          })}</ul>
        </section>
        <section className="panel">
          <h2>🏅 Vif d'or</h2>
          {(() => {
            const v = vif(state);
            if (!v.holder) return <p>Pas encore trouvé. Quand un joueur le rapporte, clique « 🏅 Vif d'or trouvé » sur sa fiche (onglet Joueurs).</p>;
            const name = state.players.find((p) => p.id === v.holder)?.name;
            return (
              <div>
                <p>Trouvé par <strong>{name}</strong>. {v.used ? <>Utilisé : <strong>{v.used.data.bonus}</strong> ({v.used.data.mode === "public" ? "en public" : "en secret"}).</> : "Pas encore utilisé."}</p>
                <button className="tiny secondary" onClick={() => run({ type: "void", ref: v.award.id })}>Annuler l'attribution</button>
              </div>
            );
          })()}
        </section>
        <section className="panel">
          <h2>Rumeurs à lire ({rumors(state).length})</h2>
          <Msg message={rumorMessage} />
          <ul className="feed">{rumors(state).map((e) => {
            const sent = told.has("Rumeur : " + e.detail);
            return (
              <li key={e.id}>{e.detail}{sent && <strong className="ok"> · publiée</strong>}
                <div className="row">
                  <button className="tiny" disabled={sent} onClick={() => runRumor({ type: "announce", text: "Rumeur : " + e.detail }, "Rumeur publiée dans la salle de jeu et sur l'écran de la maison.")}>{sent ? "Publiée ✓" : "Publier"}</button>
                  <button className="tiny secondary" onClick={() => runRumor({ type: "void", ref: e.id })}>Supprimer</button>
                </div>
              </li>
            );
          })}</ul>
        </section>
        <section className="panel">
          <h2>Actions reçues ({PHASES[state.phase]})</h2>
          <ul className="feed">{events.filter((e) => e.phase === state.phase && e.data?.power).map((e) => <li key={e.id}>{e.actorName} : {e.detail}{e.data.targets?.length ? " → " + e.data.targets.map((t) => state.players.find((p) => p.id === t)?.name).join(", ") : ""}</li>)}</ul>
        </section>
      </div>
    </div>
  );
}

function Players({ store, state }) {
  const [run, message] = useAction(store);
  const [msgFor, setMsgFor] = useState({});
  const [newName, setNewName] = useState(""), [newRole, setNewRole] = useState("Loup simple");
  const { roles } = useSession();
  const roleNames = Object.keys(roles).map((r) => (r === "Maçons" ? "Maçon" : r));
  return (
    <div>
      <Msg message={message} />
      <div className="grid cards">
        {state.players.map((p) => (
          <article key={p.id} className={`player-admin ${p.camp === "wolf" ? "wolf" : ""} ${isActive(state, p.id) ? "" : "ghost"}`}>
            <h3>{p.name} <Hearts state={state} id={p.id} /></h3>
            <label>Rôle<select value={p.role} onChange={(e) => run({ type: "setRole", id: p.id, role: e.target.value })}>{[...new Set([...roleNames, p.role])].map((r) => <option key={r}>{r}</option>)}</select></label>
            <label>Camp réel<select value={p.camp} onChange={(e) => run({ type: "setCamp", id: p.id, camp: e.target.value })}><option value="village">Village</option><option value="wolf">Loups</option></select></label>
            <div className="row">
              <button className="tiny" disabled={!isActive(state, p.id)} onClick={() => run({ type: "record", kind: "loss", target: p.id, cause: "hunter", detail: "Correction du MJ" })}>−1 vie</button>
              <button className="tiny" onClick={() => run({ type: "record", kind: "heal", target: p.id, detail: "Correction du MJ" })}>+1 vie</button>
              <button className="tiny secondary" onClick={() => run({ type: "resetPin", id: p.id })}>{p.pin ? "Réinitialiser le PIN" : "PIN non choisi"}</button>
            </div>
            <div className="row">
              {[["noVote", "Sans vote"], ["charmed", "Charmé"], ["fakeSymbol", "Faux symbole"]].map(([flag, label]) => <label className="inline" key={flag}><input type="checkbox" checked={!!p[flag]} onChange={(e) => run({ type: "setFlag", id: p.id, flag, value: e.target.checked })} /> {label}</label>)}
            </div>
            <label>Notes secrètes<textarea rows={2} defaultValue={p.notes} onBlur={(e) => e.target.value !== p.notes && run({ type: "setFlag", id: p.id, flag: "notes", value: e.target.value })} /></label>
            <label>Mission secrète (vue par le joueur)<input defaultValue={p.mission} onBlur={(e) => e.target.value !== p.mission && run({ type: "setFlag", id: p.id, flag: "mission", value: e.target.value })} /></label>
            <div className="row">
              <input placeholder="Message privé (enveloppe, info)" value={msgFor[p.id] || ""} onChange={(e) => setMsgFor({ ...msgFor, [p.id]: e.target.value })} />
              <button className="tiny" disabled={!(msgFor[p.id] || "").trim()} onClick={async () => { if (await run({ type: "answer", target: p.id, text: msgFor[p.id] })) setMsgFor({ ...msgFor, [p.id]: "" }); }}>Envoyer</button>
            </div>
            <button className="tiny secondary" onClick={() => window.confirm(`Retirer ${p.name} de la partie ?`) && run({ type: "removePlayer", id: p.id })}>Retirer du jeu</button>
            <button className="tiny" disabled={!!vif(state).holder || !isActive(state, p.id)} onClick={() => run({ type: "awardVif", id: p.id })}>🏅 Vif d'or trouvé</button>
            {powersOf(p.role).length > 0 && (
              <div className="row"><small className="muted">Rendre une action :</small>{powersOf(p.role).map((pw) => <button key={pw.key} className="tiny secondary" onClick={() => run({ type: "grant", actor: p.id, power: pw.key })}>{pw.key} +1</button>)}</div>
            )}
          </article>
        ))}
      </div>
      <form className="panel row" onSubmit={async (e) => { e.preventDefault(); if (await run({ type: "addPlayer", name: newName, role: newRole })) setNewName(""); }}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ajouter un joueur en retard" />
        <select aria-label="Rôle du nouveau joueur" value={newRole} onChange={(e) => setNewRole(e.target.value)}>{roleNames.map((r) => <option key={r}>{r}</option>)}</select>
        <button disabled={!newName.trim()}>Ajouter</button>
      </form>
    </div>
  );
}

function Journal({ store, state }) {
  const [filter, setFilter] = useState("");
  const [run, message] = useAction(store);
  const [kind, setKind] = useState("note"), [target, setTarget] = useState(""), [detail, setDetail] = useState("");
  const voided = useMemo(() => new Set(state.events.filter((e) => e.kind === "void").map((e) => e.ref)), [state.events]);
  const list = state.events.filter((e) => !filter || e.phase === filter);
  return (
    <div>
      <form className="panel row" onSubmit={async (e) => { e.preventDefault(); if (await run({ type: "record", kind, target, detail })) setDetail(""); }}>
        <select aria-label="Type d'événement" value={kind} onChange={(e) => setKind(e.target.value)}>{["note", "power", "avoided", "loss", "heal", "attack", "protection"].map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select>
        <select aria-label="Cible" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Sans cible</option>{state.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Détail ou raison" />
        <button>Noter</button>
      </form>
      <Msg message={message} />
      <label>Afficher<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Toute la partie</option>{Object.entries(PHASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <ol className="feed journal">
        {list.length === 0 && <li className="muted">Aucun événement.</li>}
        {list.map((e) => (
          <li key={e.id} className={voided.has(e.id) || e.kind === "void" ? "voided" : ""}>
            <time>{PHASES[e.phase]} · {new Date(e.time).toLocaleTimeString("fr-CA")}</time>
            {KINDS[e.kind]} : {e.actorName}{e.targetName ? " → " + e.targetName : ""}{e.kind === "vote" && e.weight > 1 ? ` (${e.weight})` : ""}{e.delta ? ` (${e.delta > 0 ? "+" : ""}${e.delta} vie)` : ""}{e.detail ? " · " + e.detail : ""}
            {!voided.has(e.id) && e.kind !== "void" && <button className="tiny secondary" onClick={() => run({ type: "void", ref: e.id })}>Annuler</button>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function End({ store, state, remote }) {
  const [run, message] = useAction(store);
  const [winner, setWinner] = useState(state.conclusion.winner);
  const [notes, setNotes] = useState(state.conclusion.notes);
  const [solos, setSolos] = useState(state.conclusion.solos || []);
  const [busy, setBusy] = useState(false);
  const [lastExport, setLastExport] = useState(null);
  const [clipList, setClipList] = useState([]);
  const date = new Date().toISOString().slice(0, 10);
  const refresh = () => { loadLastExport().then(setLastExport); listClips().then(setClipList); };
  useEffect(() => { if (!remote) refresh(); }, [remote]);

  async function clipsZip() {
    setBusy(true);
    try {
      const clips = await listClips();
      const hydrated = await Promise.all(clips.map(async (clip) => ({ ...clip, file: await getClipFile(clip) })));
      const manifest = montageManifest({ ...state, conclusion: { winner, notes, solos } }, clips);
      const extra = [
        { path: "manifest.json", file: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }) },
        { path: "LISEZMOI-montage.md", file: new Blob([montageReadme(manifest)], { type: "text/markdown" }) },
        { path: "recap-ia.md", file: new Blob([recapFile({ ...state, conclusion: { winner, notes, solos } })], { type: "text/markdown" }) },
      ];
      downloadFile(await createClipsArchive([...extra, ...hydrated]), "application/zip", `confessions-${date}.zip`);
      await recordExport(clips);
      refresh();
    } finally { setBusy(false); }
  }
  return (
    <div>
      <section className="panel">
        <h2>Résultat de la partie</h2>
        <div className="fields">
          <label>Résultat annoncé par le MJ<select value={winner} onChange={(e) => { setWinner(e.target.value); run({ type: "conclude", winner: e.target.value, notes, solos }); }}>
            <option value="">Choisir le résultat</option>{Object.entries(RESULTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <fieldset><legend>Victoires solitaires (elles s'ajoutent au résultat)</legend>
            {state.players.filter((p) => SOLO_ROLES.includes(p.role)).map((p) => (
              <label className="inline" key={p.id}><input type="checkbox" checked={solos.includes(p.id)} onChange={(e) => {
                const next = e.target.checked ? [...solos, p.id] : solos.filter((x) => x !== p.id);
                setSolos(next); run({ type: "conclude", winner, notes, solos: next });
              }} />{p.name} ({p.role})</label>
            ))}
            {!state.players.some((p) => SOLO_ROLES.includes(p.role)) && <span className="muted">Aucun rôle solitaire dans cette partie.</span>}
          </fieldset>
          <label>Derniers faits marquants<textarea rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => run({ type: "conclude", winner, notes, solos })} /></label>
        </div>
        <button onClick={() => downloadFile(recapFile({ ...state, conclusion: { winner, notes, solos } }), "text/markdown;charset=utf-8", `recap-ia-${date}.md`)}>Créer le fichier récap pour l'IA (.md)</button>
        <p className="muted">Après la révélation des rôles, donne ce fichier à ton IA. Il contient les secrets. Rien n'est envoyé automatiquement.</p>
      </section>
      <Finish store={store} state={state} />
      <Recap state={state} />
      <section className="panel">
        <h2>Sauvegardes</h2>
        <div className="row">
          <button className="secondary" onClick={() => downloadBackup(state)}>Sauvegarder la partie (JSON)</button>
          {!remote && <button className="secondary" disabled={busy} onClick={clipsZip}>{busy ? "Préparation…" : "Télécharger les confessions (ZIP)"}</button>}
        </div>
        <p className="muted">La sauvegarde contient les rôles secrets. Pour reprendre après un problème : Accueil, « Reprendre depuis un fichier ». Les vidéos ne sont pas dans ce fichier.</p>
      </section>
      {!remote && <LeaderboardFiles />}
      {!remote && <Cleanup clips={clipList} lastExport={lastExport} onDone={refresh} />}
      <Msg message={message} />
    </div>
  );
}

// Terminer la partie pour de bon : message de victoire et informations montrés dans la salle et sur l'écran de la maison.
function Finish({ store, state }) {
  const [run, message] = useAction(store);
  const ended = state.ending;
  const [msg, setMsg] = useState(ended?.message || "");
  const [info, setInfo] = useState(ended?.info || "");
  const [reveal, setReveal] = useState(ended?.reveal ?? true);
  const early = state.phase !== "4";
  const record = ended && gameRecord(state), publishLink = record && publishUrl(record);
  const end = () => {
    if (!ended && early && !window.confirm(`Le conseil final n'a pas eu lieu (on est en ${PHASES[state.phase]}). Terminer la partie quand même ?`)) return;
    run({ type: "endGame", message: msg, info, reveal }, ended ? "Texte mis à jour." : "Partie terminée.");
  };
  return (
    <section className="panel">
      <h2>{ended ? "🏁 Partie terminée" : "Terminer la partie"}</h2>
      {!ended && early && <p className="warn">Le conseil final n'a pas encore été atteint : tu es en {PHASES[state.phase]}.</p>}
      {!ended && !state.conclusion.winner && <p className="warn">Choisis d'abord le résultat ci-dessus.</p>}
      <div className="fields">
        <label className="wide">Message de victoire (affiché en grand)<input value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Ex. : Le village a tenu bon. Bravo à tous !" /></label>
        <label className="wide">Informations à l'écran<textarea rows={3} maxLength={2000} value={info} onChange={(e) => setInfo(e.target.value)} placeholder="Ce que tout le monde peut lire : merci, prochain rendez-vous, vidéo à venir…" /></label>
        <label className="inline wide"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Révéler qui était qui (rôles) dans la salle et sur l'écran de la maison</label>
      </div>
      <div className="row">
        <button disabled={!state.conclusion.winner} onClick={end}>{ended ? "Mettre à jour le texte" : "Terminer la partie"}</button>
        {ended && publishLink && <a className="button secondary" href={publishLink} target="_blank" rel="noopener noreferrer">Publier dans le classement</a>}
        {ended && <button className="secondary" onClick={() => run({ type: "reopenGame" }, "Partie rouverte. Votes et actions restent fermés.")}>Rouvrir la partie</button>}
      </div>
      <p className="muted">Ferme les votes et les actions. Le message et les informations sont publics, n'y mets aucun secret.</p>
      <Msg message={message} />
    </section>
  );
}

// Récap lisible à l'écran du MJ (le fichier pour l'IA est plus haut).
function Recap({ state }) {
  const events = liveEvents(state);
  const count = (kind) => events.filter((e) => e.kind === kind).length;
  return (
    <section className="panel">
      <h2>Récap de la partie</h2>
      <p>{RESULTS[state.conclusion.winner] || "Résultat non renseigné"} · {PHASES[state.phase]} · {count("vote")} bulletins · {count("loss")} vies perdues · {count("confession")} confessions · {count("rumor")} rumeurs</p>
      <ul className="feed">{state.players.map((p) => <li key={p.id}>{p.name} : {p.role} ({p.camp === "wolf" ? "loups" : "village"}) <Hearts state={state} id={p.id} /></li>)}</ul>
      <h3>Moments marquants</h3>
      <ul className="feed">{highlights(state, events).map((h, i) => <li key={i}><time>{h.manche}</time> {h.text}</li>)}</ul>
    </section>
  );
}

// Classement : fichier à garder (sauvegarde) et à publier avec le site (public/classement.json, voir scripts/classement.mjs).
function LeaderboardFiles() {
  const [message, setMessage] = useState({ text: "", error: false });
  const attempt = async (fn) => { try { setMessage({ text: await fn(), error: false }); } catch (e) { setMessage({ text: e.message, error: true }); } };
  const exportAll = async () => {
    downloadFile(exportFile(await loadAll()), "application/json", `classement-${new Date().toISOString().slice(0, 10)}.json`);
    return "Fichier téléchargé.";
  };
  return (
    <section className="panel">
      <h2>Classement : fichier</h2>
      <div className="row">
        <button className="secondary" onClick={() => attempt(exportAll)}>Exporter le classement (JSON)</button>
        <label className="button secondary">Importer un fichier
          <input type="file" accept="application/json" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) attempt(async () => `${await importRecords(file)} partie(s) lue(s), ajoutées à cet ordinateur.`); }} />
        </label>
      </div>
      <p className="muted">L'export contient toutes les parties (publiées et de cet ordinateur). L'import ajoute les parties absentes, sans doublon. Pour publier sur le site : bouton « Publier dans le classement » à la fin de la partie (ouvre une issue GitHub, un workflow fait le reste), ou le workflow « Classement » à la main (colle le contenu du fichier), ou <code>npm run classement -- fichier.json</code> puis commit.</p>
      <Msg message={message} />
    </section>
  );
}

// Effacement volontaire. Jamais automatique : un téléchargement peut échouer sans prévenir.
function Cleanup({ clips, lastExport, onDone }) {
  const missing = unexportedClips(clips, lastExport);
  const guard = (what) => {
    if (missing.length) return window.prompt(`${missing.length} vidéo(s) n'ont jamais été exportées. ${what} Tape EFFACER pour continuer.`) === "EFFACER";
    return window.confirm(`${what} Tu as vérifié que le ZIP s'ouvre ?`);
  };
  return (
    <section className="panel">
      <h2>Effacer de cet ordinateur</h2>
      <p className="muted">« Effacer toute la partie » garde le classement. Utilise « Effacer le classement » pour le remettre à zéro.</p>
      <p>{clips.length} vidéo(s) ici. {lastExport ? `Dernier export : ${new Date(lastExport.at).toLocaleString("fr-CA")} (${lastExport.ids.length} clip(s)).` : "Aucun export ZIP fait."}{missing.length > 0 && <strong className="warn"> {missing.length} vidéo(s) jamais exportée(s).</strong>}</p>
      <div className="row">
        <button className="secondary" disabled={!clips.length} onClick={async () => { if (guard("Les vidéos seront supprimées pour toujours.")) { await wipeVideos(); onDone(); } }}>Effacer les vidéos seulement</button>
        <button className="secondary" onClick={async () => { if (window.confirm("Effacer tout le classement (toutes les parties passées) ? Impossible à annuler.")) await clearRecords(); }}>Effacer le classement</button>
        <button className="secondary" onClick={async () => { if (window.prompt("Effacer la partie, les vidéos, la copie de secours et les réglages de cet ordinateur. Impossible à annuler. Tape EFFACER pour continuer.") === "EFFACER" && (!missing.length || guard("Des vidéos seront perdues."))) { await wipeEverything(); window.location.hash = "#/"; window.location.reload(); } }}>Effacer toute la partie</button>
      </div>
      <p className="muted">Après l'export : ouvre le ZIP pour vérifier, déplace-le hors du dossier Téléchargements (vidéos et rôles secrets, non chiffrés), et supprime les anciens fichiers <code>nuit-des-secrets-…json</code>. La partie reste ensuite sur l'appareil du MJ si tu veux la garder (récap, journal).</p>
    </section>
  );
}
