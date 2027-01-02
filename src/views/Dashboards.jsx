import React from "react";
import { insights, powerLabel } from "../game/leaderboard.js";
import { BarList, COLORS, Heatmap, SplitBar, Tile } from "./charts.jsx";

const s = (n) => (n > 1 ? "s" : "");
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const Empty = ({ children }) => <p className="muted">{children}</p>;
const NO_DATA = "Pas encore de données : elles viennent des parties jouées dans l'app (pas des parties ajoutées à la main).";
const Legend = ({ good, bad }) => <p className="muted"><i className="swatch" style={{ background: "var(--c1)" }} />{good} <i className="swatch" style={{ background: "var(--c-lost)" }} />{bad}</p>;

// Rôles et pouvoirs : qui joue quoi, qui utilise quoi, qui bloque, qui tire juste, qui vote juste.
export function Powers({ records, players }) {
  const { roles, powerUse } = insights(records);
  const hunters = players.filter((p) => p.shots.total > 0);
  const shots = hunters.reduce((n, p) => ({ total: n.total + p.shots.total, wolves: n.wolves + p.shots.wolves }), { total: 0, wolves: 0 });
  const blockers = players.filter((p) => p.powers.bloque).sort((a, b) => b.powers.bloque - a.powers.bloque);
  const blocked = players.filter((p) => p.blocked).sort((a, b) => b.blocked - a.blocked);
  const voters = players.filter((p) => p.votes.total > 0).sort((a, b) => b.votes.wolves / b.votes.total - a.votes.wolves / a.votes.total || b.votes.total - a.votes.total);
  return (
    <>
      <section className="panel">
        <h2>Rôles joués</h2>
        <BarList label="Rôles joués" rows={roles.map((r) => ({ key: r.role, label: r.role, total: r.games, wins: r.wins, tip: `${r.role} : ${r.games} partie${s(r.games)}, ${r.wins} victoire${s(r.wins)} (${pct(r.wins, r.games)} %)` }))} />
        <Legend good="Victoires" bad="Défaites" />
      </section>
      <section className="panel">
        <h2>Qui a joué quel rôle</h2>
        <Heatmap label="Rôles par joueur" rows={players.map((p) => p.name)} cols={roles.map((r) => r.role)} value={(name, role) => players.find((p) => p.name === name).roles[role]?.games || 0} />
      </section>
      <section className="panel">
        <h2>Pouvoirs joués</h2>
        {powerUse.length === 0 ? <Empty>{NO_DATA}</Empty> : (
          <BarList label="Pouvoirs joués" rows={powerUse.slice(0, 12).map((u) => ({ key: u.role + u.power, label: `${u.role} : ${powerLabel(u.power)}`, total: u.count, tip: Object.entries(u.by).map(([n, c]) => `${n} ×${c}`).join(", ") }))} />
        )}
      </section>
      <div className="columns">
        <section className="panel">
          <h2>Tirs du Chasseur</h2>
          {hunters.length === 0 ? <Empty>{NO_DATA}</Empty> : <>
            <div className="tiles"><Tile label="Tirs" value={shots.total} /><Tile label="Sur un loup" value={`${pct(shots.wolves, shots.total)} %`} /></div>
            <BarList label="Tirs par joueur" rows={hunters.map((p) => ({ key: p.name, label: p.name, total: p.shots.total, wins: p.shots.wolves, tip: `${p.name} : ${p.shots.wolves} tir${s(p.shots.wolves)} sur un loup, ${p.shots.total - p.shots.wolves} sur un innocent` }))} />
            <Legend good="Sur un loup" bad="Sur un innocent" />
          </>}
        </section>
        <section className="panel">
          <h2>Pouvoirs bloqués</h2>
          {blockers.length === 0 && blocked.length === 0 ? <Empty>{NO_DATA}</Empty> : <>
            <h3>Qui bloque</h3>
            <BarList label="Blocages joués" rows={blockers.map((p) => ({ key: p.name, label: p.name, total: p.powers.bloque, tip: `${p.name} : ${p.powers.bloque} blocage${s(p.powers.bloque)} (${Object.keys(p.roles).join(", ")})` }))} />
            <h3>Qui est bloqué</h3>
            <BarList label="Blocages subis" rows={blocked.map((p) => ({ key: p.name, label: p.name, total: p.blocked, tip: `${p.name} : bloqué${p.blocked > 1 ? "e" : ""} ${p.blocked} fois` }))} />
          </>}
        </section>
      </div>
      <section className="panel">
        <h2>Flair au vote</h2>
        <p className="muted">Bulletins des joueurs du village mis sur un loup. Le vote d'un loup n'est pas compté.</p>
        {voters.length === 0 ? <Empty>{NO_DATA}</Empty> : <>
          <BarList label="Bulletins sur un loup" rows={voters.map((p) => ({ key: p.name, label: p.name, total: p.votes.total, wins: p.votes.wolves, tip: `${p.name} : ${p.votes.wolves} bulletin${s(p.votes.wolves)} sur un loup, sur ${p.votes.total} (${pct(p.votes.wolves, p.votes.total)} %)` }))} />
          <Legend good="Sur un loup" bad="Sur un innocent" />
        </>}
      </section>
    </>
  );
}

// Scénarios : combien de fois joués, qui a gagné (camp), et quels joueurs ont gagné dedans.
export function Scenarios({ records }) {
  const { scenarios } = insights(records);
  return (
    <>
      <section className="panel">
        <h2>Scénarios joués</h2>
        <BarList label="Parties par scénario" rows={scenarios.map((x) => ({ key: x.name, label: x.name, total: x.games, tip: `${x.name} : ${x.games} partie${s(x.games)}` }))} />
      </section>
      <div className="columns">
        {scenarios.map((x) => (
          <section className="panel" key={x.name} aria-label={x.name}>
            <h3>{x.name}</h3>
            <p className="muted">{x.games} partie{s(x.games)}</p>
            <SplitBar label={`Qui a gagné : ${x.name}`} parts={[
              { label: "Village", value: x.results.village, color: COLORS.village },
              { label: "Loups", value: x.results.wolf, color: COLORS.wolf },
              { label: "Solitaire", value: x.results.solo, color: COLORS.solo },
            ]} />
            <p>Joueurs gagnants : {Object.entries(x.winners).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ×${c}`).join(", ") || "personne"}</p>
          </section>
        ))}
      </div>
    </>
  );
}
