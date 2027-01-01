import React, { useEffect, useRef, useState } from "react";
import { useSession } from "../session.jsx";
import {
  availablePowers, ballotsLeft, confessionsLeft, inbox, isActive, isWolf, liveEvents, loverOf, player, vif,
} from "../game/engine.js";
import { PHASES, SOLO_ROLES, VIF_BONUSES, shownRole } from "../game/rules.js";
import { Hearts, Msg, useAction } from "./shared.jsx";
import Recorder from "../confessional/Recorder.jsx";
import { saveClip } from "../confessional/lib/recordingsApi.js";

const NOTES = ["DO", "RÉ", "MI", "FA", "SOL", "LA", "SI"];
const TABS = [["carte", "Ma carte"], ["voter", "Voter"], ["pouvoir", "Mon pouvoir"], ["rumeur", "Rumeur"], ["messages", "Messages"], ["confession", "Confession"]];

export default function PlayerScreen({ store, state, id, onExit }) {
  const { roles } = useSession();
  const me = player(state, id);
  const [tab, setTab] = useState("carte");
  const [charmSeen, setCharmSeen] = useState(false);
  const [loveSeen, setLoveSeen] = useState(false);
  const charmed = me.charmed && isActive(state, id); // le charme tombe avec l'élimination
  const lover = loverOf(state, id);
  const inLove = lover && isActive(state, id); // le lien s'éteint avec l'élimination
  const note = NOTES[state.players.findIndex((p) => p.id === id) % NOTES.length];
  const [context, setContext] = useState("libre");
  const [run, message, setMessage] = useAction(store);
  const idleLimit = tab === "confession" ? 120000 : 15000;
  const timer = useRef();

  // Retour à la liste après un moment sans toucher l'écran, ou si l'onglet est caché.
  useEffect(() => {
    const reset = () => { clearTimeout(timer.current); timer.current = setTimeout(onExit, idleLimit); };
    const hide = () => document.hidden && onExit();
    reset();
    ["pointerdown", "keydown"].forEach((n) => window.addEventListener(n, reset));
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer.current);
      ["pointerdown", "keydown"].forEach((n) => window.removeEventListener(n, reset));
      document.removeEventListener("visibilitychange", hide);
    };
  }, [idleLimit, onExit]);

  const unread = inbox(state, id).length;
  return (
    <section className="panel player">
      {charmed && !charmSeen && (
        <div className="charm-overlay" role="alertdialog" aria-label="Tu es charmé(e)">
          <div className="charm-icon" aria-hidden="true">🎵</div>
          <div className="charm-note">{note}</div>
          <p>Tu entends une flûte. Tu es sous le charme.</p>
          <p className="muted">Tu ne sais pas qui joue.</p>
          <button onClick={() => setCharmSeen(true)}>Compris</button>
        </div>
      )}
      {inLove && !loveSeen && !(charmed && !charmSeen) && (
        <div className="charm-overlay love" role="alertdialog" aria-label="Tu es amoureux(se)">
          <div className="charm-icon" aria-hidden="true">💘</div>
          <div className="charm-note">{lover.name}</div>
          <p>Tu es amoureux(se) de {lover.name}.</p>
          <p className="muted">Si l'un de vous perd sa dernière vie, l'autre perd 1 vie. Vous pouvez être de camps opposés.</p>
          <button onClick={() => setLoveSeen(true)}>Compris</button>
        </div>
      )}
      <header className="bar">
        <h2>{me.name} <Hearts state={state} id={id} /></h2>
        <button className="secondary" onClick={onExit}>Quitter (cache ton écran)</button>
      </header>
      {inLove && <div className="charm-banner love">{isActive(state, lover.id) ? "💘" : "💔"} Amoureux(se) de {lover.name}{isActive(state, lover.id) ? "" : " (éliminé(e))"}</div>}
      {charmed && <div className="charm-banner">🎵 {note} · sous le charme de la flûte</div>}
      <nav className="tabs" aria-label="Menu du joueur">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? "active" : "secondary"}
            onClick={() => { setTab(key); setMessage({ text: "" }); if (key !== "confession") setContext("libre"); }}>
            {label}{key === "messages" && unread ? ` (${unread})` : ""}
          </button>
        ))}
      </nav>
      {tab === "carte" && <Card state={state} me={me} roles={roles} />}
      {tab === "voter" && (
        <Vote state={state} me={me} run={run} onVoted={() => {
          if (state.control.confessionalOpen && confessionsLeft(state, id) > 0) {
            setContext("vote");
            setMessage({ text: "Vote enregistré. Tu peux expliquer ton vote dans l'onglet Confession.", error: false });
          }
        }} />
      )}
      {tab === "pouvoir" && <Powers state={state} me={me} run={run} />}
      {tab === "rumeur" && <Rumor run={run} auto={state.config.auto} />}
      {tab === "messages" && <Inbox state={state} id={id} />}
      {tab === "confession" && <Confession store={store} state={state} me={me} context={context} />}
      <Msg message={message} />
    </section>
  );
}

function Card({ state, me, roles }) {
  const shown = shownRole(me.role);
  const info = roles[shown === "Maçon" ? "Maçons" : shown];
  const dormant = me.role === "Loup dormant"; // il se croit Voyante : ni camp ni symbole affichés
  const wolf = isWolf(state, me.id) && !dormant;
  const [open, setOpen] = useState(false); // le rôle reste caché tant que le joueur ne le découvre pas
  if (!open) return <div className="card"><p>Personne ne doit regarder ton écran.</p><button onClick={() => setOpen(true)}>👁 Découvrir mon rôle</button></div>;
  return (
    <div className="card">
      <p className="eyebrow">TON RÔLE SECRET</p>
      <h2>{shown}</h2>
      <p>{info?.text || "Demande les détails au MJ."}</p>
      <p>Ton camp : <strong>{wolf ? "Loups 🐺" : SOLO_ROLES.includes(me.role) ? "Solitaire" : "Village"}</strong></p>
      {(wolf || me.fakeSymbol) && state.config.symbol && <p className="symbol">Symbole de meute : <strong>{state.config.symbol}</strong></p>}
      {state.config.auto && me.role === "Maçon" && <p>L'autre Maçon : <strong>{state.players.filter((p) => p.role === "Maçon" && p.id !== me.id).map((p) => p.name).join(", ")}</strong></p>}
      {me.mission && <p>Ta mission secrète : {me.mission}</p>}
      {vif(state).holder === me.id && <p className="symbol">🏅 Tu as trouvé le Vif d'or. {vif(state).used ? "Tu l'as déjà utilisé." : "Utilise-le quand tu veux, dans l'onglet Mon pouvoir."}</p>}
      {me.noVote && <p className="warn">Tu as perdu ton droit de vote.</p>}
      {!isActive(state, me.id) && <p className="warn">Tu es un fantôme : tu restes à la soirée, mais tu ne votes plus.</p>}
    </div>
  );
}

function Vote({ state, me, run, onVoted }) {
  const left = ballotsLeft(state, me.id);
  const mine = liveEvents(state).filter((e) => e.kind === "vote" && e.actor === me.id && e.phase === state.phase);
  return (
    <div>
      <p>{state.control.voteOpen ? <>Bulletins restants : <strong>{left}</strong> sur {state.config.ballots}</> : "Le vote est fermé."}</p>
      <div className="grid">
        {state.players.filter((p) => p.id !== me.id && isActive(state, p.id)).map((p) => (
          <button key={p.id} disabled={!state.control.voteOpen || left <= 0 || !isActive(state, me.id)}
            onClick={async () => { if (await run({ type: "vote", actor: me.id, target: p.id })) onVoted(); }}>
            Voter {p.name}
          </button>
        ))}
      </div>
      {mine.length > 0 && <p className="muted">Tes votes : {mine.map((e) => e.targetName).join(", ")}</p>}
    </div>
  );
}

function Powers({ state, me, run }) {
  const list = availablePowers(state, me.id);
  const wolf = isWolf(state, me.id);
  const hasVif = vif(state).holder === me.id;
  if (!list.length && !wolf && !hasVif) return <p>Ton rôle n'a pas d'action à jouer ici. {state.config.auto ? "Les réponses arrivent" : "Le MJ te donne ses réponses"} dans l'onglet Messages.</p>;
  return (
    <div>
      {hasVif && <VifForm state={state} me={me} run={run} />}
      {list.map((power) => <PowerForm key={power.key} power={power} state={state} me={me} run={run} />)}
      {wolf && me.role !== "Loup dormant" && state.phase === "1" && !state.control.resolving && <PackPaper state={state} me={me} run={run} />}
    </div>
  );
}

function PowerForm({ power, state, me, run }) {
  const [min, max] = Array.isArray(power.targets) ? power.targets : [power.targets, power.targets];
  const [picked, setPicked] = useState([]);
  const [choice, setChoice] = useState("");
  const [text, setText] = useState("");
  const candidates = state.players.filter((p) => isActive(state, p.id) && (p.id !== me.id || power.key === "cupidon" || power.key === "salvateur"));
  const toggle = (id) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < max ? [...cur, id] : cur));
  return (
    <fieldset className="power" disabled={!!power.reason}>
      <legend>{power.label} <small>({power.left} restant{power.left > 1 ? "s" : ""})</small></legend>
      {power.reason && <p className="muted">{power.reason}</p>}
      {max > 0 && (
        <div className="grid">
          {candidates.map((p) => <button type="button" key={p.id} className={picked.includes(p.id) ? "active" : "secondary"} onClick={() => toggle(p.id)}>{p.name}</button>)}
        </div>
      )}
      {power.choices && (
        <div className="row">
          {power.choices.map(([v, l]) => <button type="button" key={v} className={choice === v ? "active" : "secondary"} onClick={() => setChoice(v)}>{l}</button>)}
        </div>
      )}
      {power.text && <input value={text} maxLength={300} placeholder="Ta question oui/non" onChange={(e) => setText(e.target.value)} />}
      <button type="button" disabled={picked.length < min}
        onClick={async () => { if (await run({ type: "action", actor: me.id, power: power.key, targets: picked, choice, text }, state.config.auto ? "Enregistré. Résultat à la prochaine cloche." : "Envoyé au MJ.")) { setPicked([]); setText(""); } }}>
        {state.config.auto ? "Valider" : "Envoyer au MJ"}
      </button>
    </fieldset>
  );
}

function VifForm({ state, me, run }) {
  const [bonus, setBonus] = useState("");
  const [mode, setMode] = useState("secret");
  const used = vif(state).used;
  return (
    <fieldset className="power" disabled={!!used || !isActive(state, me.id)}>
      <legend>🏅 Vif d'or <small>(une seule fois)</small></legend>
      {used ? <p className="muted">Déjà utilisé : {used.data.bonus}.</p> : <p className="muted">Choisis ton avantage. Le MJ l'applique à la prochaine résolution.</p>}
      <div className="grid">{VIF_BONUSES.map((b) => <button type="button" key={b} className={bonus === b ? "active" : "secondary"} onClick={() => setBonus(b)}>{b}</button>)}</div>
      <div className="row">
        <button type="button" className={mode === "secret" ? "active" : "secondary"} onClick={() => setMode("secret")}>En secret</button>
        <button type="button" className={mode === "public" ? "active" : "secondary"} onClick={() => setMode("public")}>Devant tout le monde</button>
      </div>
      <button type="button" disabled={!bonus} onClick={() => run({ type: "useVif", actor: me.id, bonus, mode }, mode === "public" ? "Annoncé au village." : "Envoyé au MJ, en secret.")}>Utiliser le Vif d'or</button>
    </fieldset>
  );
}

function PackPaper({ state, me, run }) {
  const [found, setFound] = useState([]);
  const sent = liveEvents(state).some((e) => e.actor === me.id && e.data?.power === "meute");
  return (
    <fieldset className="power">
      <legend>Papier de meute <small>(avant la deadline)</small></legend>
      <p className="muted">Les loups que tu as trouvés (3 maximum). Le dernier papier envoyé compte.{sent ? " Tu en as déjà envoyé un." : ""}</p>
      <div className="grid">
        {state.players.filter((p) => p.id !== me.id).map((p) => (
          <button type="button" key={p.id} className={found.includes(p.id) ? "active" : "secondary"}
            onClick={() => setFound((f) => (f.includes(p.id) ? f.filter((x) => x !== p.id) : f.length < 3 ? [...f, p.id] : f))}>
            {p.name}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => run({ type: "wolfPaper", actor: me.id, found }, "Papier envoyé.")}>Envoyer le papier</button>
    </fieldset>
  );
}

function Rumor({ run, auto }) {
  const [text, setText] = useState("");
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (await run({ type: "rumor", text }, "Rumeur déposée. Personne ne sait qui l'a écrite.")) setText(""); }}>
      <p>Écris une rumeur anonyme. Elle peut être vraie ou fausse. {auto ? "Une rumeur est lue à chaque cloche." : "Le MJ en lit une de temps en temps."}</p>
      <textarea rows={4} maxLength={280} value={text} onChange={(e) => setText(e.target.value)} placeholder="Je pense que ___ est un loup." />
      <button disabled={!text.trim()}>Déposer dans la boîte</button>
    </form>
  );
}

function Inbox({ state, id }) {
  const list = inbox(state, id).slice().reverse();
  if (!list.length) return <p className="muted">Aucun message.</p>;
  return <ul className="feed">{list.map((e) => <li key={e.id}><time>{PHASES[e.phase]}</time> {e.detail}</li>)}</ul>;
}

function Confession({ store, state, me, context }) {
  const [saved, setSaved] = useState(0);
  const [consent, setConsent] = useState(true);
  const left = confessionsLeft(state, me.id);
  if (!state.control.confessionalOpen) return <p>Le confessionnal est fermé (quête ou annonce). Reviens dans un moment.</p>;
  if (left <= 0 && saved === 0) return <p>Tu as utilisé toutes tes confessions ({state.config.confessionLimit}).</p>;
  return (
    <div>
      <p>
        {context === "vote" ? "Explique ton vote. " : ""}
        Il te reste {left === Infinity ? "autant de confessions que tu veux" : `${left} confession${left > 1 ? "s" : ""}`}. {state.config.confessionSeconds} secondes maximum.
      </p>
      {saved > 0 && <p className="ok">Confession gardée. Merci !</p>}
      {left > 0 && (
        <>
        <label className="inline"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> J'accepte que cette confession apparaisse dans le montage de la soirée</label>
        <Recorder key={saved} name={me.name} maxSeconds={state.config.confessionSeconds}
          onSave={async (blob, { seconds }) => {
            const clip = await saveClip(me.name, blob, { playerId: me.id, manche: state.phase, context, consent, seconds: Math.round(seconds) });
            await store.dispatch({ type: "confession", actor: me.id, clipId: `${clip.folderName}/${clip.fileName}`, context, consent, seconds });
            return clip;
          }}
          onSaved={() => setSaved((n) => n + 1)} />
        </>
      )}
    </div>
  );
}
