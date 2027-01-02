import React, { useState } from "react";
import { lives } from "../game/engine.js";
import { PHASES } from "../game/rules.js";

export function Hearts({ state, id }) {
  const n = lives(state, id);
  return <span className="hearts" aria-label={n === 0 ? "éliminé" : `${n} vie${n > 1 ? "s" : ""}`}>{n === 0 ? "👻" : n === 1 ? "❤️ ❌" : "❤️ ❤️"}</span>;
}

export const Loading = ({ children = "Chargement…" }) => <p className="game-loading" role="status"><span className="spinner" aria-hidden="true" /> {children}</p>;

// Lance une commande et garde le message d'erreur des règles.
export function useAction(store) {
  const [message, setMessage] = useState({ text: "", error: false });
  const run = async (cmd, okText = "") => {
    try { await store.dispatch(cmd); setMessage({ text: okText, error: false }); return true; }
    catch (e) { setMessage({ text: e.message, error: true }); return false; }
  };
  return [run, message, setMessage];
}

export const Msg = ({ message }) => (message.text ? <p className={message.error ? "error" : "ok"} role={message.error ? "alert" : "status"}>{message.text}</p> : null);

export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(r).padStart(2, "0");
}

let audio;
export function beep() {
  try {
    audio ||= new AudioContext();
    [0, 0.35, 0.7].forEach((t) => {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = 880; gain.gain.value = 0.15;
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + t); osc.stop(audio.currentTime + t + 0.25);
    });
  } catch { /* pas de son */ }
}

// Déroulement de la partie : les 5 interventions (cloches), celles passées, celle en cours, celles à venir.
// `tl` vient de timeline(state) ou de publicView(state).timeline.
export function Timeline({ tl }) {
  const cur = tl.bells.reduce((n, b, i) => (b.done ? i : n), 0);
  const time = (b) => new Date(b.at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" });
  return (
    <ol className="timeline" aria-label="Déroulement de la partie">
      {tl.bells.map((b, i) => {
        const [head, text] = b.label.split(":");
        return (
          <li key={b.id} className={i < cur ? "done" : i === cur ? "now" : ""} aria-current={i === cur ? "step" : undefined}>
            <small>{head} · {time(b)}</small>
            <span>{text?.trim()}</span>
            {i === cur && <em>📍 On est ici : {tl.ended ? "🏁 Partie terminée" : tl.resolving ? "résolution en cours" : PHASES[tl.phase]}</em>}
          </li>
        );
      })}
    </ol>
  );
}

// Fin de partie : résultat, message de victoire du MJ, informations, et qui était qui si le MJ le veut.
// `ending` vient de endingView(state) ou de publicView(state).ending.
export function Ending({ ending }) {
  return (
    <section className="panel ending">
      <h2>🏁 {ending.result || "Partie terminée"}</h2>
      {ending.message && <p className="ending-message">{ending.message}</p>}
      {ending.info && <p className="ending-info">{ending.info}</p>}
      {ending.solos.length > 0 && <p>Victoire solitaire : {ending.solos.join(", ")}.</p>}
      {ending.reveal && <>
        <h3>Qui était qui</h3>
        <ul className="feed">{ending.reveal.map((p) => <li key={p.id}>{p.name} : {p.role}{p.alive ? "" : " (éliminé)"}</li>)}</ul>
      </>}
    </section>
  );
}
