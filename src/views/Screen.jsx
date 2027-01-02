import React, { useEffect, useMemo, useState } from "react";
import { useNow, useSession, useStatus } from "../session.jsx";
import { useGame } from "../game/store.js";
import { connectScreen } from "../game/sync.js";
import { publicView } from "../game/engine.js";
import { PHASES } from "../game/rules.js";
import { Ending, Timeline, formatClock } from "./shared.jsx";

// Écran de la maison : ce que les villageois ont le droit de voir, rien d'autre.
export default function Screen() {
  const { host } = useSession();
  return host ? <LocalScreen host={host} /> : <RemoteScreen />;
}

function LocalScreen({ host }) {
  const state = useGame(host);
  return <Display view={publicView(state)} status="cet ordinateur" />;
}

function RemoteScreen() {
  const [code, setCode] = useState(() => localStorage.getItem("screen-code") || "");
  const [link, setLink] = useState(null);
  useEffect(() => {
    if (!code) return undefined;
    const l = connectScreen({ code });
    setLink(l);
    return () => l.stop();
  }, [code]);
  const status = useStatus(link);
  const view = useGame(link?.store || NONE);
  if (!code) {
    return (
      <main className="game gate">
        <form className="panel" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.target).get("code").trim().toUpperCase(); localStorage.setItem("screen-code", v); setCode(v); }}>
          <h2>Écran de la maison</h2>
          <p className="muted">Entre le code de la partie. Cet écran montre seulement les vies, la manche, le temps et les annonces du MJ.</p>
          <label>Code de la partie<input name="code" maxLength={4} autoCapitalize="characters" required /></label>
          <button>Afficher</button>
        </form>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="game gate">
        <p>Connexion à la partie {code} : {status}…</p>
        <button className="secondary" onClick={() => { localStorage.removeItem("screen-code"); setCode(""); }}>Changer de code</button>
      </main>
    );
  }
  return <Display view={view} status={status} />;
}
const NONE = { getState: () => null, subscribe: () => () => {} };

function Display({ view, status }) {
  const now = useNow();
  const c = view.control;
  const left = view.bell ? new Date(view.bell.at) - (c.pausedAt ? new Date(c.pausedAt) : now) : null;
  const alive = view.players.filter((p) => p.lives > 0);
  const ghosts = view.players.filter((p) => p.lives === 0);
  const hearts = (n) => (n === 0 ? "👻" : n === 1 ? "❤️ ❌" : "❤️ ❤️");
  return (
    <main className="game screen">
      <header className="screen-top">
        <h1>{PHASES[view.phase]}</h1>
        <div className="screen-clock">
          {view.ending ? "🏁 Partie terminée" : c.resolving ? "🔔 Le MJ résout la manche" : view.bell ? <>⏳ {c.pausedAt ? "Pause · " : ""}{left > 0 ? formatClock(left) : "cloche imminente"} <small>{view.bell.label}</small></> : "Dernière manche"}
        </div>
        <div className="chips">
          <span className={`chip ${c.voteOpen ? "on" : ""}`}>{c.voteOpen ? "Vote ouvert" : "Vote fermé"}</span>
          <span className={`chip ${c.actionsOpen ? "on" : ""}`}>{c.actionsOpen ? "Actions ouvertes" : "Actions fermées"}</span>
          <span className={`chip ${c.confessionalOpen ? "on" : ""}`}>{c.confessionalOpen ? "Confessionnal ouvert" : "Confessionnal fermé"}</span>
          <span className="chip">🎥 {view.confessions} confession{view.confessions > 1 ? "s" : ""}</span>
        </div>
      </header>
      {view.ending && <Ending ending={view.ending} />}
      <Timeline tl={view.timeline} />
      <section className="screen-players">
        {alive.map((p) => <div key={p.id} className={`screen-player ${p.lives === 1 ? "hurt" : ""}`}><strong>{p.name}</strong><span>{hearts(p.lives)}</span></div>)}
      </section>
      {ghosts.length > 0 && <p className="screen-ghosts">👻 Fantômes : {ghosts.map((p) => p.name).join(", ")}</p>}
      <section className="screen-feed">
        <h2>Annonces du village</h2>
        {view.announcements.length === 0 && <p className="muted">Rien pour l'instant.</p>}
        <ul className="feed">{[...view.announcements].reverse().map((e) => <li key={e.id}><time>{new Date(e.time).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}</time>{e.detail}</li>)}</ul>
      </section>
      <footer className="muted screen-foot">{view.players.length} joueurs · {alive.length} en vie · liaison : {status}</footer>
    </main>
  );
}
