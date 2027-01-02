import React, { useEffect, useState } from "react";
import { finalCount, isActive, liveEvents, player, resolveView, soloHints, suggestInvestigation, winHint } from "../game/engine.js";
import { PHASES } from "../game/rules.js";
import { downloadBackup } from "../game/backup.js";
import { Msg, useAction } from "./shared.jsx";

const name = (state, id) => player(state, id)?.name || "?";
const pow = (state, e) => `${e.actorName} : ${e.detail}${e.data?.targets?.length ? " → " + e.data.targets.map((t) => name(state, t)).join(", ") : ""}${e.data?.choice ? " (" + e.data.choice + ")" : ""}${e.data?.text ? " « " + e.data.text + " »" : ""}`;

// Résolution d'une manche, dans l'ordre des règles. Rien ne s'applique tout seul : le MJ clique.
export default function Resolve({ store, state }) {
  const [phase, setPhase] = useState(state.phase);
  useEffect(() => setPhase(state.phase), [state.phase]); // « Ouvrir la manche suivante » : l'onglet suit, sinon les boutons rejouent la manche d'avant
  const [run, message] = useAction(store);
  const view = resolveView(state, phase);
  const hint = winHint(state);
  const count = state.phase === "4" && !hint ? finalCount(state).text : ""; // conseil final sans gagnant : décompte des vies des loups
  const solo = soloHints(state);
  const next = String(Number(state.phase) + 1);
  const Void = ({ e }) => <button className="tiny secondary" onClick={() => run({ type: "void", ref: e.id })}>Annuler</button>;
  const Life = ({ target, label = "Perd 1 vie", cause, by }) => <button className="tiny" disabled={!isActive(state, target)} onClick={() => run({ type: "record", kind: "loss", target, cause, by, detail: label === "Perd 1 vie" ? "" : label })}>{label}</button>;
  const Avoid = ({ target }) => <button className="tiny secondary" onClick={() => { const why = window.prompt("Pourquoi la perte de vie est évitée ?"); if (why) run({ type: "record", kind: "avoided", target, detail: why }); }}>Évitée…</button>;
  const top = view.votes[0], tie = view.votes[1] && view.votes[1][1] === top?.[1];

  return (
    <div>
      <div className="row">
        <label>Manche<select value={phase} onChange={(e) => setPhase(e.target.value)}>{Object.entries(PHASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {!state.control.resolving && <button onClick={async () => { if (await run({ type: "ring" }) && store.kind === "host") downloadBackup(store.getState(), "cloche"); }}>🔔 Sonner la cloche (ferme votes et actions)</button>}
        {state.control.resolving && Number(state.phase) < 4 && <button onClick={() => run({ type: "openManche", phase: next })}>Ouvrir {PHASES[next]}</button>}
      </div>
      <Msg message={message} />
      {hint && <p className="warn">Indice de fin : {hint} (à confirmer par le MJ)</p>}
      {count && <p className="warn">Décompte du conseil final : {count} (à confirmer par le MJ)</p>}
      {solo.map((s) => <p className="warn" key={s}>Victoire solitaire : {s} (à cocher dans l'onglet Fin)</p>)}

      <Step n="1" title="Protections">
        {view.protections.map((e) => <li key={e.id}>{pow(state, e)} <Void e={e} /></li>)}
        <li className="muted">Soldat : ignore la 1re attaque des loups contre lui.</li>
      </Step>
      <Step n="2" title="Blocages (Loup empoisonneur)">
        {view.blocks.map((e) => <li key={e.id}>{pow(state, e)} <Void e={e} /></li>)}
      </Step>
      <Step n="3" title="Attaques des loups">
        {view.attacks.map((e) => <li key={e.id}>{e.actorName} → <strong>{e.targetName}</strong> <Life target={e.target} cause="attack" by={e.actor} /> <Avoid target={e.target} /> <Void e={e} /></li>)}
        {view.papers.map((e) => <li key={e.id} className="muted">Papier de meute de {e.actorName} : {e.data.found.map((t) => name(state, t)).join(", ") || "personne"}</li>)}
      </Step>
      <Step n="4" title="Pouvoirs d'action">
        {view.actions.map((e) => {
          const t = e.data.targets[0];
          return (
            <li key={e.id}>{pow(state, e)}{" "}
              <Blocked by={view.blockedBy[e.actor]} />
              {e.data.power === "poison" && <Life target={t} label="Perd 1 vie" />}
              {e.data.power === "vif" && e.data.bonus === "Soin" && <button className="tiny" onClick={() => run({ type: "record", kind: "heal", target: e.actor, detail: "Vif d'or : Soin" })}>Soin +1</button>}
              {e.data.power === "soin" && <button className="tiny" onClick={() => run({ type: "record", kind: "heal", target: t, detail: "Potion de soin" })}>Soin +1</button>}
              {e.data.power === "tir" && <Life target={t} cause="hunter" label="Perd 1 vie (Chasseur)" />}
              {e.data.power === "corbeau" && <button className="tiny" onClick={() => run({ type: "record", kind: "vote", target: t, weight: 2, detail: "Corbeau : 2 bulletins" })}>+2 bulletins</button>}
              {e.data.power === "charme" && e.data.targets.map((id) => <button className="tiny" key={id} onClick={() => run({ type: "setFlag", id, flag: "charmed", value: true })}>Charmer {name(state, id)}</button>)}
              {e.data.power === "infect" && <button className="tiny" disabled={!isActive(state, t)} onClick={() => run({ type: "setCamp", id: t, camp: "wolf" })}>Convertir en loup</button>}
              <Void e={e} />
            </li>
          );
        })}
      </Step>
      <Step n="5" title="Vote du village">
        {view.votes.length === 0 && <li className="muted">Aucun vote.</li>}
        {view.votes.map(([id, n], i) => <li key={id}>{name(state, id)} : <strong>{n}</strong> bulletin{n > 1 ? "s" : ""} {i === 0 && !tie && <><Life target={id} cause="vote" label="Le plus voté perd 1 vie" /> <Avoid target={id} /></>}</li>)}
        {tie && <li className="warn">Égalité : le Maire départage, sinon personne ne perd de vie.{view.votes.filter(([, n]) => n === top[1]).map(([id]) => <Life key={id} target={id} cause="vote" label={`${name(state, id)} perd 1 vie`} />)}</li>}
        <li className="muted">Idiot : un vote ne lui retire pas de vie. Double voix, Veto et Corbeau : ajuste avec des bulletins ou une note.</li>
      </Step>
      <Step n="6" title="Effets en chaîne">
        {view.chain.length === 0 && <li className="muted">Rien à signaler.</li>}
        {view.chain.map((c, i) => <li key={i}>{c.text} {c.cmd && <button className="tiny" onClick={() => run(c.cmd)}>Appliquer</button>}</li>)}
      </Step>
      <Step n="7" title="Informations à envoyer">
        {view.infos.length === 0 && <li className="muted">Aucune demande.</li>}
        {view.infos.map(({ event, done }) => <InfoRow key={event.id} state={state} event={event} done={done} run={run} blockedBy={view.blockedBy[event.actor]} />)}
        <li className="muted">Fossoyeur : dis-lui le rôle du dernier éliminé. Empathe, Montreur d'ours : réponses à la cloche (onglet Joueurs, message privé).</li>
      </Step>
      <h3>Résultat de la manche</h3>
      <ul className="feed">{view.losses.map((e) => <li key={e.id}>{e.kind === "loss" ? "−1 vie" : e.kind === "heal" ? "+1 vie" : "Évitée"} : {e.targetName} {e.detail && "· " + e.detail} <Void e={e} /></li>)}{view.losses.length === 0 && <li className="muted">Rien d'appliqué.</li>}</ul>
    </div>
  );
}

const Step = ({ n, title, children }) => <section className="step"><h3>{n}. {title}</h3><ul className="feed">{children}</ul></section>;
const Blocked = ({ by }) => by ? <strong className="warn">Bloqué par {by} : annule ce pouvoir. </strong> : null;

function InfoRow({ state, event, done, run, blockedBy }) {
  const p = event.data.power;
  let suggestion = "";
  if (p === "voyante") { const s = suggestInvestigation(state, event.actor, event.data.targets[0]); suggestion = s.answer; }
  if (p === "renard") suggestion = event.data.targets.some((t) => player(state, t)?.camp === "wolf") ? "Au moins un loup" : "Aucun loup";
  if (p === "espion") suggestion = event.data.targets.map((t) => `${name(state, t)} : ${player(state, t)?.role}`).join(" ; ");
  if (p === "espionnage") suggestion = "Cibles des attaques : " + liveEvents(state).filter((e) => e.kind === "attack" && e.phase === event.phase).map((e) => e.targetName).join(", ");
  const why = p === "voyante" ? suggestInvestigation(state, event.actor, event.data.targets[0]).why.join(" ") : "";
  const [text, setText] = useState(suggestion);
  return (
    <li className={done ? "done" : ""}>
      {pow(state, event)} {done && <strong>· répondu</strong>} <Blocked by={blockedBy} />
      {why && <small className="muted"> {why}</small>}
      <div className="row"><input value={text} onChange={(e) => setText(e.target.value)} aria-label="Réponse" />
        <button className="tiny" onClick={() => run({ type: "answer", target: event.actor, re: event.id, text: (p === "voyante" ? `Enquête sur ${name(state, event.data.targets[0])} : ` : "") + text })}>Envoyer</button></div>
    </li>
  );
}
