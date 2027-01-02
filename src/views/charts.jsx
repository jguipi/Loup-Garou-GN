import React from "react";

// Petits graphiques en HTML/CSS, sans bibliothèque. Couleurs : variables --c1 à --c3 et --c-lost (game.css, palette validée).
// L'infobulle est du CSS pur (data-tip) : elle s'ouvre au survol et au clavier. Les valeurs restent lisibles sans elle (bout de barre, tableau).
export const COLORS = { village: "var(--c1)", wolf: "var(--c2)", solo: "var(--c3)" };

// Barres horizontales. Ligne : { key, label, total, wins?, tip }. Avec `wins`, la part gagnée est en accent et le reste en gris.
export function BarList({ rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ul className="barlist" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key} tabIndex={0} data-tip={r.tip}>
          <span className="barlist-name">{r.label}</span>
          <span className="barlist-track">
            <span className="barlist-bar" style={{ width: `${(100 * r.total) / max}%` }}>
              {r.wins == null ? <i style={{ flex: 1 }} /> : <>
                {r.wins > 0 && <i style={{ flex: r.wins }} />}
                {r.total > r.wins && <i className="lost" style={{ flex: r.total - r.wins }} />}
              </>}
            </span>
            <b>{r.total}</b>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Un tout coupé en parts : barre épaisse, part en % dedans si elle y tient, légende avec les noms.
export function SplitBar({ parts, label }) {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((n, p) => n + p.value, 0);
  if (!total) return null;
  return (
    <figure className="splitbar" aria-label={label}>
      <div className="splitbar-bar">
        {shown.map((p) => {
          const pct = Math.round((100 * p.value) / total);
          return <span key={p.label} tabIndex={0} data-tip={`${p.label} : ${p.value} (${pct} %)`} style={{ flex: p.value, background: p.color }}>{pct >= 15 ? `${pct} %` : ""}</span>;
        })}
      </div>
      <figcaption>{shown.map((p) => <span key={p.label}><i style={{ background: p.color }} />{p.label} {p.value}</span>)}</figcaption>
    </figure>
  );
}

// Les dernières parties d'un joueur, de la plus ancienne à la plus récente. La lettre dit le résultat : pas la couleur seule.
export function FormStrip({ games }) {
  return (
    <ol className="formstrip" aria-label="Dernières parties">
      {games.map((g) => (
        <li key={g.id} tabIndex={0} data-tip={`${new Date(g.date).toLocaleDateString("fr-CA")} : ${g.role}, ${g.won ? "victoire" : "défaite"}`}>
          <span className={g.won ? "won" : "lost"}>{g.won ? "V" : "D"}</span>
        </li>
      ))}
    </ol>
  );
}

export const Tile = ({ label, value }) => <div className="tile"><small>{label}</small><strong>{value}</strong></div>;

// Grille joueurs × colonnes. Plus la case est vive, plus la valeur est grande. Les chiffres sont dans les cases : le tableau est aussi la vue texte.
export function Heatmap({ rows, cols, value, label }) {
  const max = Math.max(1, ...rows.flatMap((r) => cols.map((c) => value(r, c))));
  return (
    <div className="table-wrap">
      <table className="heatmap" aria-label={label}>
        <thead><tr><td />{cols.map((c) => <th key={c} scope="col"><span>{c}</span></th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r}>
            <th scope="row">{r}</th>
            {cols.map((c) => {
              const v = value(r, c);
              return <td key={c} tabIndex={v ? 0 : undefined} data-tip={v ? `${r} : ${c} ×${v}` : undefined}
                style={v ? { background: `color-mix(in srgb, var(--c1) ${25 + (75 * v) / max}%, transparent)`, color: v / max > 0.6 ? "#08102a" : undefined } : undefined}>{v || ""}</td>;
            })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
