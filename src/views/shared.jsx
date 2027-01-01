import React, { useState } from "react";
import { lives } from "../game/engine.js";

export function Hearts({ state, id }) {
  const n = lives(state, id);
  return <span className="hearts" aria-label={n === 0 ? "éliminé" : `${n} vie${n > 1 ? "s" : ""}`}>{n === 0 ? "👻" : n === 1 ? "❤️ ❌" : "❤️ ❤️"}</span>;
}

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
