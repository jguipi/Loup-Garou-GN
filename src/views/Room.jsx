import React, { useEffect, useRef, useState } from "react";
import { go, useNow, useSession, useStatus } from "../session.jsx";
import { useGame } from "../game/store.js";
import { announcements, confessionsOf, currentQuest, isActive, lives, liveEvents, endingView, nextBell, timeline } from "../game/engine.js";
import { PHASES } from "../game/rules.js";
import { verifySecret, hashSecret } from "../game/crypto.js";
import { Ending, Hearts, Msg, Timeline, beep, formatClock, useAction } from "./shared.jsx";
import PlayerScreen from "./Player.jsx";

export default function Room() {
  const { host, sync } = useSession();
  if (!host) return <main className="game"><p>Aucune partie. <a href="#/nouvelle">Démarrer une partie</a></p></main>;
  return <RoomInner host={host} sync={sync} />;
}

function Countdown({ state, now }) {
  const bell = nextBell(state);
  const alerted = useRef(null);
  const at = bell ? new Date(bell.at).getTime() : 0;
  const ref = state.control.pausedAt ? new Date(state.control.pausedAt).getTime() : now;
  useEffect(() => {
    if (bell && !state.control.pausedAt && at <= now && alerted.current !== bell.id) { alerted.current = bell.id; beep(); }
  }, [now, bell?.id]);
  if (endingView(state)) return <span className="chip">🏁 Partie terminée</span>;
  if (state.control.resolving) return <span className="chip hot">🔔 {state.config.auto ? "Résolution de la manche" : "Le MJ résout la manche"}</span>;
  if (!bell) return <span className="chip">Plus de cloche prévue</span>;
  const left = at - ref;
  return <span className={`chip ${left < 120000 ? "hot" : ""}`}>⏳ {state.control.pausedAt ? "Pause · " : ""}{left > 0 ? formatClock(left) : "cloche imminente"} · {bell.label.split(":")[0]}</span>;
}

function RoomInner({ host, sync }) {
  const state = useGame(host);
  const now = useNow();
  const status = useStatus(sync);
  const [who, setWho] = useState(null);      // joueur connecté
  const [asking, setAsking] = useState(null); // joueur qui saisit son PIN
  const c = { ...state.control, auto: state.config.auto };
  const ending = endingView(state);
  const total = liveEvents(state).filter((e) => e.kind === "confession").length;

  return (
    <main className="game room">
      <header className="bar">
        <div>
          <h1>{PHASES[state.phase]}</h1>
          <div className="chips">
            <Countdown state={state} now={now} />
            <span className={`chip ${c.voteOpen ? "on" : ""}`}>{c.voteOpen ? "Vote ouvert" : "Vote fermé"}</span>
            <span className={`chip ${c.actionsOpen ? "on" : ""}`}>{c.actionsOpen ? "Actions ouvertes" : "Actions fermées"}</span>
            <span className={`chip ${c.confessionalOpen ? "on" : ""}`}>{c.confessionalOpen ? "Confessionnal ouvert" : "Confessionnal fermé"}</span>
          </div>
        </div>
        <div className="row"><span className="muted">{c.auto ? "Sans MJ (bêta)" : `MJ : ${status}`} · code {state.config.code} · 🎥 {total}</span><a href="#/classement">Classement</a><a href="#/">Accueil</a></div>
      </header>

      <Timeline tl={timeline(state)} />
      {c.auto && <AutoError />}
      {c.auto && <p className="warn">Partie sans MJ (bêta) : cette fonction est en test. Si quelque chose ne va pas, note-le et dis-le à l'organisateur.</p>}
      {ending && <Ending ending={ending} />}
      {ending && c.auto && <EndingText store={host} state={state} />}
      {who ? (
        <PlayerScreen store={host} state={state} id={who} onExit={() => setWho(null)} />
      ) : asking ? (
        <PinPad state={state} store={host} id={asking} onDone={(id) => { setAsking(null); if (id) setWho(id); }} />
      ) : (
        <>
          <h2>C'est qui ? Touche ton nom.</h2>
          <div className="grid">
            {state.players.map((p) => (
              <button key={p.id} className={`player-card ${lives(state, p.id) === 0 ? "ghost" : ""}`} onClick={() => setAsking(p.id)}>
                <strong>{p.name}</strong>
                <Hearts state={state} id={p.id} />
                <small>🎥 {confessionsOf(state, p.id).length}</small>
              </button>
            ))}
          </div>
          {c.auto && <QuestPanel store={host} state={state} />}
          <section className="panel">
            <h2>Annonces du village</h2>
            {announcements(state).length === 0 && <p className="muted">Rien pour l'instant.</p>}
            <ul className="feed">{announcements(state).slice(-6).reverse().map((e) => <li key={e.id}><time>{new Date(e.time).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}</time> {e.detail}</li>)}</ul>
          </section>
        </>
      )}
    </main>
  );
}

// Partie sans MJ : la résolution d'une cloche a planté. Sans ça, la partie resterait bloquée sans un mot.
function AutoError() {
  const { autoError, retryAuto, skipAuto } = useSession();
  if (!autoError) return null;
  return (
    <section className="panel" role="alert">
      <h2>La résolution de la manche a échoué</h2>
      <p className="error">{autoError}</p>
      <div className="row">
        <button onClick={retryAuto}>Réessayer</button>
        <button className="secondary" onClick={() => { if (window.confirm("Passer la manche sans aucun effet (attaques, votes, pouvoirs) ?")) skipAuto(); }}>Passer la manche sans effet</button>
      </div>
    </section>
  );
}

// Partie sans MJ : la quête se décide ensemble, sur cet écran. Rien de secret ici : les choix secrets passent par le PIN.
function QuestPanel({ store, state }) {
  const [run, message] = useAction(store);
  const q = currentQuest(state);
  if (!q?.open) return null;
  const sure = (text, cmd, ok) => window.confirm(text) && run(cmd, ok);
  const team = (ids) => ids.map((id) => state.players.find((p) => p.id === id).name).join(", ");
  let body;
  if (!q.picked) {
    body = (
      <>
        <p>{q.options.length > 1 ? "Choisissez ensemble la quête à jouer maintenant." : "La quête à jouer maintenant :"}</p>
        <div className="grid">
          {q.options.map((card) => (
            <div key={card.name} className="card">
              <h3>{card.name}</h3>
              <p className="muted">{card.kind}, {card.duration}</p>
              <p>{card.howNoGm}</p>
              <button onClick={() => sure(`Jouer « ${card.name} » ?`, { type: "pickQuest", name: card.name }, "Quête lancée.")}>Jouer cette quête</button>
            </div>
          ))}
        </div>
      </>
    );
  } else if (!q.result) {
    body = (
      <>
        <p><strong>{q.picked.name}</strong> ({q.picked.kind}, {q.picked.duration}). {q.picked.howNoGm}</p>
        {q.duel ? (
          <>
            <p>Équipe A : {team(q.teams[0])}.<br />Équipe B : {team(q.teams[1])}.</p>
            <div className="row">{[0, 1].map((i) => <button key={i} onClick={() => sure(`L'équipe ${"AB"[i]} a gagné ?`, { type: "questResult", team: i }, "Résultat noté.")}>L'équipe {"AB"[i]} a gagné</button>)}</div>
          </>
        ) : (
          <div className="row">
            <button onClick={() => sure("La quête est réussie ?", { type: "questResult", success: true }, "Résultat noté.")}>✅ Réussie</button>
            <button className="secondary" onClick={() => sure("La quête est échouée ?", { type: "questResult", success: false }, "Résultat noté.")}>❌ Échouée</button>
          </div>
        )}
      </>
    );
  } else if (q.result.success && !q.reward) {
    body = (
      <>
        <p>Votez à main levée : qui reçoit le bonus du village ? Puis touchez son nom.</p>
        <div className="grid">
          {state.players.filter((p) => isActive(state, p.id)).map((p) => <button key={p.id} className="secondary" onClick={() => sure(`Le bonus va à ${p.name} ?`, { type: "questGive", target: p.id }, "Bonus donné.")}>{p.name}</button>)}
        </div>
      </>
    );
  } else {
    body = <p className="muted">{q.reward ? "Quête terminée. Le bonus ou l'avantage s'applique à la prochaine cloche." : q.duel ? `L'équipe ${"AB"[q.result.team]} choisit en secret qui reçoit le bonus (onglet Mon pouvoir).` : "Les loups choisissent leur avantage en secret (onglet Mon pouvoir)."}</p>;
  }
  return (
    <section className="panel">
      <h2>🎯 Quête {q.n}</h2>
      {body}
      <Msg message={message} />
    </section>
  );
}

// Partie sans MJ : les joueurs écrivent eux-mêmes le message de victoire et les informations de l'écran.
function EndingText({ store, state }) {
  const [run, message] = useAction(store);
  const [msg, setMsg] = useState(state.ending?.message || "");
  const [info, setInfo] = useState(state.ending?.info ?? state.conclusion.notes);
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); run({ type: "endGame", message: msg, info, reveal: true }, "Affiché sur les écrans."); }}>
      <h2>Message de fin</h2>
      <label>Message de victoire<input value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Ex. : Le village a tenu bon. Bravo à tous !" /></label>
      <label>Informations à l'écran<textarea rows={3} maxLength={2000} value={info} onChange={(e) => setInfo(e.target.value)} /></label>
      <button>Afficher</button>
      <Msg message={message} />
    </form>
  );
}

function PinPad({ state, store, id, onDone }) {
  const p = state.players.find((x) => x.id === id);
  const first = !p.pin;
  const [pin, setPin] = useState("");
  const [firstPin, setFirstPin] = useState("");
  const [message, setMessage] = useState("");
  const [fails, setFails] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);

  useEffect(() => { const t = setTimeout(() => onDone(null), 30000); return () => clearTimeout(t); }, [pin]);

  async function submit(value) {
    if (Date.now() < lockedUntil) { setMessage("Trop d'essais. Attends un peu."); setPin(""); return; }
    if (first) {
      if (!firstPin) { setFirstPin(value); setPin(""); setMessage("Tape ton PIN encore une fois."); return; }
      if (firstPin !== value) { setFirstPin(""); setPin(""); setMessage("Les deux PIN sont différents. Recommence."); return; }
      await store.dispatch({ type: "setPin", id, pin: await hashSecret(value) });
      onDone(id);
    } else if (await verifySecret(value, p.pin)) onDone(id);
    else {
      const n = fails + 1;
      setFails(n); setPin(""); setMessage("PIN incorrect.");
      if (n >= 5) { setLockedUntil(Date.now() + 30000); setFails(0); setMessage("5 erreurs. Bloqué 30 secondes."); }
    }
  }
  const press = (d) => { const next = (pin + d).slice(0, 4); setPin(next); if (next.length === 4) submit(next); };

  // Le clavier marche comme les touches : chiffres, Retour arrière (⌫), Échap (Retour).
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((cur) => cur.slice(0, -1));
      else if (e.key === "Escape") onDone(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section className="panel pinpad">
      <h2>{p.name}</h2>
      <p>{first ? (firstPin ? "Confirme ton PIN à 4 chiffres." : "Première connexion : choisis un PIN à 4 chiffres. Ne le dis à personne.") : "Tape ton PIN."}</p>
      <div className="dots" role="img" aria-label={`${pin.length} chiffres saisis`}>{[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? "full" : ""} />)}</div>
      <div className="keys">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <button key={d} className="secondary" onClick={() => press(String(d))}>{d}</button>)}
        <button className="secondary" onClick={() => onDone(null)}>Retour</button>
        <button className="secondary" onClick={() => press("0")}>0</button>
        <button className="secondary" onClick={() => setPin(pin.slice(0, -1))}>⌫</button>
      </div>
      {message && <p className="warn" role="status">{message}</p>}
    </section>
  );
}
