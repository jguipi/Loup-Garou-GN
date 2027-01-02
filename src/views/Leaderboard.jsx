import React, { useEffect, useState } from "react";
import { go } from "../session.jsx";
import { RESULTS } from "../game/rules.js";
import { downloadFile } from "../game/backup.js";
import { exportFile, history, loadPublished, loadRecords, mergeRecords, powerLabel, resultShares, standings } from "../game/leaderboard.js";
import { BarList, COLORS, FormStrip, SplitBar, Tile } from "./charts.jsx";
import { Powers, Scenarios } from "./Dashboards.jsx";
import { Loading } from "./shared.jsx";

// Page ouverte à tous, sans mot de passe. Elle se met à jour quand une partie se termine.
export default function Leaderboard() {
  const [records, setRecords] = useState(null);
  const [fetching, setFetching] = useState(true); // le fichier des parties publiées (réseau) arrive parfois après les parties de cet ordinateur
  const [tab, setTab] = useState("classement");
  const [copied, setCopied] = useState("");
  const [picked, setPicked] = useState(null); // nom du joueur dont on montre les statistiques
  useEffect(() => {
    let published = [], gone = false;
    const load = async () => { const local = await loadRecords().catch(() => []); if (!gone) setRecords(mergeRecords(published, local)); };
    load();
    loadPublished().then((list) => { published = list; setFetching(false); return load(); });
    window.addEventListener("leaderboard", load);
    return () => { gone = true; window.removeEventListener("leaderboard", load); };
  }, []);
  useEffect(() => {
    if (!picked) return;
    const esc = (e) => e.key === "Escape" && setPicked(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [picked]);
  const rows = records ? standings(records) : [];
  if (!records || (fetching && rows.length === 0)) return <Loading>Chargement du classement…</Loading>;
  const pct = (s) => Math.round((100 * s.wins) / s.games);
  const shares = resultShares(records);
  const copy = async () => { try { await navigator.clipboard.writeText(exportFile(records)); setCopied("Copié."); } catch { setCopied("Copie impossible : utilise le fichier."); } };
  const one = rows.find((s) => s.name === picked);
  return (
    <main className="game">
      <header className="bar">
        <div><h1>Classement</h1><p className="muted">{records.length} partie{records.length > 1 ? "s" : ""} terminée{records.length > 1 ? "s" : ""}. Mis à jour à la fin de chaque partie.</p></div>
        <div className="row"><a href="../">Page d'accueil</a><a href="#/">Menu du jeu</a><button className="secondary" onClick={() => go("#/salle")}>Salle de jeu</button></div>
      </header>
      {fetching && <Loading>Chargement des parties publiées…</Loading>}
      {rows.length > 0 && (
        <div className="row">
          <button className="secondary" onClick={() => downloadFile(exportFile(records), "application/json", `classement-${new Date().toISOString().slice(0, 10)}.json`)}>Exporter le classement (fichier)</button>
          <button className="secondary" onClick={copy}>Copier le contenu (pour le workflow GitHub)</button>
          {copied && <span role="status" className="muted">{copied}</span>}
        </div>
      )}
      {rows.length > 0 && <nav className="tabs" aria-label="Tableaux de bord">{[["classement", "Classement"], ["pouvoirs", "Rôles et pouvoirs"], ["scenarios", "Scénarios"], ...(records.some((g) => g.highlights?.length) ? [["faits", "Faits marquants"]] : [])].map(([k, l]) => <button key={k} className={tab === k ? "active" : "secondary"} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>}
      {tab === "pouvoirs" && rows.length > 0 && <Powers records={records} players={rows} />}
      {tab === "faits" && [...records].reverse().filter((g) => g.highlights?.length).map((g) => (
        <section className="panel" key={g.id}>
          <h2>{g.scenario || "Partie"} · {new Date(g.date).toLocaleDateString("fr-FR")}</h2>
          <p className="muted">{RESULTS[g.result]}</p>
          <ul>{g.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        </section>
      ))}
      {tab === "scenarios" && rows.length > 0 && <Scenarios records={records} />}
      {tab === "classement" && rows.length > 0 && (
        <section className="panel">
          <div className="tiles">
            <Tile label="Parties" value={records.length} />
            <Tile label="Joueurs" value={rows.length} />
            <Tile label="Victoires du village" value={`${Math.round((100 * shares.village) / records.length)} %`} />
          </div>
          <div className="columns">
            <div>
              <h2>Qui a le plus gagné</h2>
              <BarList label="Victoires par joueur" rows={rows.slice(0, 10).map((s) => ({ key: s.name, label: s.name, total: s.wins, tip: `${s.name} : ${s.wins} victoire${s.wins > 1 ? "s" : ""} sur ${s.games} (${pct(s)} %)` }))} />
            </div>
            <div>
              <h2>Qui gagne les parties</h2>
              <SplitBar label="Issue des parties" parts={[
                { label: "Village", value: shares.village, color: COLORS.village },
                { label: "Loups", value: shares.wolf, color: COLORS.wolf },
                { label: "Solitaire", value: shares.solo, color: COLORS.solo },
              ]} />
            </div>
          </div>
        </section>
      )}
      {rows.length === 0 ? <p className="panel">Aucune partie terminée pour l'instant.</p> : tab === "classement" && (
        <section className="panel table-wrap">
          <table className="leaderboard">
            <thead><tr><th>#</th><th>Joueur</th><th>Parties</th><th>Victoires</th><th>Défaites</th><th>% vict.</th><th>Fois loup</th><th className="roles">Rôles joués</th></tr></thead>
            <tbody>{rows.map((s, i) => (
              <tr key={s.name}>
                <td>{i + 1}</td><th scope="row"><button className="linklike" aria-pressed={picked === s.name} onClick={() => setPicked(picked === s.name ? null : s.name)}>{s.name}</button></th><td>{s.games}</td><td>{s.wins}</td><td>{s.losses}</td>
                <td>{pct(s)} %</td><td>{s.wolf}</td>
                <td className="roles">{Object.entries(s.roles).sort((a, b) => b[1].games - a[1].games).map(([role, r]) => `${role} ×${r.games}${r.wins ? ` (${r.wins} V)` : ""}`).join(", ")}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      {tab === "classement" && one && (
        <div className="modal-back" onClick={() => setPicked(null)}>
        <section className="modal" role="dialog" aria-modal="true" aria-label={`Statistiques de ${one.name}`} onClick={(e) => e.stopPropagation()}>
          <div className="bar"><h2>{one.name}</h2><button className="secondary tiny" autoFocus onClick={() => setPicked(null)}>Fermer</button></div>
          <div className="tiles">
            <Tile label="Parties" value={one.games} /><Tile label="Victoires" value={one.wins} />
            <Tile label="% victoires" value={`${pct(one)} %`} /><Tile label="Fois loup" value={one.wolf} />
            {one.tracked > 0 && <Tile label="Survie" value={`${Math.round((100 * one.survived) / one.tracked)} %`} />}
            {one.shots.total > 0 && <Tile label="Tirs sur un loup" value={`${one.shots.wolves}/${one.shots.total}`} />}
            {one.votes.total > 0 && <Tile label="Votes sur un loup" value={`${one.votes.wolves}/${one.votes.total}`} />}
            {(one.powers.bloque > 0 || one.blocked > 0) && <Tile label="Blocages faits / subis" value={`${one.powers.bloque || 0} / ${one.blocked}`} />}
          </div>
          <div className="columns">
            <div>
              <h3>Rôles joués</h3>
              <BarList label="Rôles joués" rows={Object.entries(one.roles).sort((a, b) => b[1].games - a[1].games).map(([role, r]) => ({ key: role, label: role, total: r.games, wins: r.wins, tip: `${role} : ${r.games} partie${r.games > 1 ? "s" : ""}, ${r.wins} victoire${r.wins > 1 ? "s" : ""}` }))} />
              <p className="muted"><i className="swatch" style={{ background: "var(--c1)" }} />Victoires <i className="swatch" style={{ background: "var(--c-lost)" }} />Défaites</p>
            </div>
            <div>
              {Object.keys(one.powers).length > 0 && <>
                <h3>Pouvoirs joués</h3>
                <BarList label="Pouvoirs joués" rows={Object.entries(one.powers).sort((a, b) => b[1] - a[1]).map(([key, n]) => ({ key, label: powerLabel(key), total: n, tip: `${powerLabel(key)} : ${n} fois` }))} />
              </>}
              <h3>Camp au départ</h3>
              <SplitBar label="Camp au départ" parts={[{ label: "Village", value: one.games - one.wolf, color: COLORS.village }, { label: "Loups", value: one.wolf, color: COLORS.wolf }]} />
              <h3>Dernières parties</h3>
              <FormStrip games={history(records, one.name).slice(-10)} />
            </div>
          </div>
        </section>
        </div>
      )}
      {tab === "classement" && records.length > 0 && (
        <section className="panel">
          <h2>Dernières parties</h2>
          <ul className="feed">{records.slice(-5).reverse().map((g) => <li key={g.id}><time>{new Date(g.date).toLocaleDateString("fr-CA")}</time> {RESULTS[g.result]} · {g.players.length} joueurs</li>)}</ul>
        </section>
      )}
    </main>
  );
}
