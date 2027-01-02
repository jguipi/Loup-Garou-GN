import React, { useEffect, useState } from "react";
import { NEEDS_GM, needsGmToPlay } from "../game/auto.js";

// « Loup simple », « Loup simple » -> [["Loup simple", 2]]
const counted = (roles) => [...roles.reduce((m, r) => m.set(r, (m.get(r) || 0) + 1), new Map())];

// Fenêtre de choix d'un scénario, sur le modèle de la page « Scénarios et quêtes » des règles.
export default function ScenarioPicker({ scenarios, auto = false, onPick, onClose }) {
  const [count, setCount] = useState("");
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const playable = scenarios.map((sc, index) => ({ sc, index })).filter(({ sc }) => !(auto && needsGmToPlay(sc.roles))); // sans MJ, pas de scénario dont les loups ne jouent jamais
  const shown = playable.filter(({ sc }) => !count || sc.roles.length === Number(count));

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Choisir un scénario" onClick={(e) => e.stopPropagation()}>
        <header className="bar">
          <h2>Choisir un scénario</h2>
          <button type="button" className="secondary" autoFocus onClick={onClose}>Fermer</button>
        </header>
        <label>Nombre de joueurs
          <select value={count} onChange={(e) => setCount(e.target.value)}>
            <option value="">Tous</option>
            {[...new Set(playable.map(({ sc }) => sc.roles.length))].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} joueurs</option>)}
          </select>
        </label>
        <div className="sc-grid">
          {shown.map(({ sc, index }) => (
            <article className="sc-card" key={sc.label} style={{ "--h": (Number(sc.num) * 53 + 200) % 360 }}>
              <p className="sc-num">Scénario {sc.num} · {sc.roles.length} joueurs</p>
              <h3>{sc.name}</h3>
              {sc.ambiance && <p className="sc-ambiance">{sc.ambiance}</p>}
              {sc.who && <p className="muted">Pour qui : {sc.who}</p>}
              <div className="role-chips">
                {sc.groups.flatMap((g) => counted(g.roles).map(([role, n]) => <span key={g.kind + role} className={`role-chip ${g.kind}`}>{role}{n > 1 ? ` ×${n}` : ""}</span>))}
              </div>
              {auto && sc.roles.some((r) => NEEDS_GM.includes(r)) && <p className="warn">Sans MJ, sans effet : {[...new Set(sc.roles.filter((r) => NEEDS_GM.includes(r)))].join(", ")}.</p>}
              {sc.twist && <p className="sc-twist"><strong>Twist{sc.twist.title ? ` : ${sc.twist.title}` : ""}.</strong> {sc.twist.text}</p>}
              {sc.quests.length > 0 && <p className="muted">Quêtes : {sc.quests.join(", ")}</p>}
              <button type="button" aria-label={`Choisir ${sc.label}`} onClick={() => onPick(index)}>Choisir ce scénario</button>
            </article>
          ))}
          {shown.length === 0 && <p className="muted">Aucun scénario pour ce nombre de joueurs.</p>}
        </div>
      </div>
    </div>
  );
}
