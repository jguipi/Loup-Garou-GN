import React, { useEffect, useMemo, useState } from "react";
import { go, useSession } from "../session.jsx";
import { newState, GameError } from "../game/engine.js";
import { hashSecret } from "../game/crypto.js";
import { SOLO_ROLES, bellTimes, defaultCamp, defaultTimes, wolfCount } from "../game/rules.js";
import { NEEDS_GM } from "../game/auto.js";
import { suggestSymbol } from "../game/symbols.js";
import { loadAll, standings } from "../game/leaderboard.js";
import ScenarioPicker from "./ScenarioPicker.jsx";

const LABELS = [
  "Intervention 1 : le jeu commence",
  "Intervention 2 : fin de la manche 1, deadline de la meute",
  "Intervention 3 : fin de la manche 2",
  "Intervention 4 : fin de la manche 3",
  "Intervention 5 : conseil final",
];
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");

export default function Setup() {
  const { host, roles, scenarios, startNewGame } = useSession();
  const roleNames = useMemo(() => Object.keys(roles).map((r) => (r === "Maçons" ? "Maçon" : r)), [roles]);
  const [picking, setPicking] = useState(false);
  const [auto, setAuto] = useState(false);
  const [scenario, setScenario] = useState(""); // « 8. Brouillard » : gardé dans la partie pour les statistiques par scénario
  const [hidden, setHidden] = useState(null); // sans MJ : { label, roles } du scénario, tirés au sort au lancement et jamais affichés par joueur
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [players, setPlayers] = useState([{ name: "", role: "" }, { name: "", role: "" }, { name: "", role: "" }, { name: "", role: "" }, { name: "", role: "" }, { name: "", role: "" }]);
  const [times, setTimes] = useState(() => defaultTimes(6)); // à partir de l'heure qu'il est
  const [edited, setEdited] = useState(false); // tant que personne n'a touché aux heures, elles repartent de l'heure actuelle
  const [symbol, setSymbol] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState([]); // noms déjà joués (classement), les plus réguliers d'abord : même graphie = statistiques cumulées
  useEffect(() => { loadAll().then((records) => setKnown(standings(records).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, "fr")).map((s) => s.name))).catch(() => {}); }, []);

  const filled = players.filter((p) => p.name.trim());
  const wolves = filled.filter((p) => defaultCamp(p.role) === "wolf").length;
  const warnings = [];
  if (!auto && filled.length && wolves !== wolfCount(filled.length) && !(wolves === 0 && filled.some((p) => SOLO_ROLES.includes(p.role)))) warnings.push(`Pour ${filled.length} joueurs, les règles prévoient ${wolfCount(filled.length)} loups (tu en as ${wolves}). Sans loup, il faut au moins un rôle solitaire.`);
  if (!auto && filled.length <= 6 && filled.some((p) => ["Maçon", "Chien-loup", "Infect Père des Loups"].includes(p.role))) warnings.push("À 6 joueurs, pas de Maçons, de Chien-loup ni d'Infect Père des Loups.");

  const gmRoles = auto && hidden ? [...new Set(hidden.roles.filter((r) => NEEDS_GM.includes(r)))] : []; // la composition est publique, pas qui a quoi
  if (gmRoles.length) warnings.push(`Sans MJ, ces rôles n'ont aucun effet : ${gmRoles.join(", ")}. Choisis-en d'autres.`);

  const typed = new Set(players.map((p) => p.name.trim().toLocaleLowerCase("fr")));
  const unused = known.filter((n) => !typed.has(n.toLocaleLowerCase("fr")));
  // Un nom connu prend la première case vide, ou une nouvelle case s'il n'y en a plus.
  const pickName = (name) => {
    const i = players.findIndex((p) => !p.name.trim());
    if (i >= 0) return setPlayers((list) => list.map((p, j) => (j === i ? { ...p, name } : p)));
    if (players.length < 20) { setPlayers([...players, { name, role: "" }]); changeCount(players.length + 1); }
  };
  const set = (i, patch) => setPlayers((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const shuffled = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const shuffle = () => {
    const assigned = shuffled(players.map((p) => p.role).filter(Boolean));
    let k = 0;
    setPlayers((list) => list.map((p) => (p.role ? { ...p, role: assigned[k++] } : p)));
  };
  // Charge les rôles d'un scénario, mélangés. Les noms déjà tapés restent.
  const loadScenario = (index) => {
    const { roles: picked, label, num, name, questCards = [] } = scenarios[index];
    setScenario(`${num}. ${name}`);
    const mixed = shuffled(picked);
    // Sans MJ : les quêtes du scénario d'abord, les autres en réserve pour proposer toujours 2 quêtes.
    const others = [...new Map(scenarios.flatMap((sc) => sc.questCards || []).map((q) => [q.name, q])).values()].filter((q) => !questCards.some((c) => c.name === q.name));
    if (auto) setHidden({ label, roles: mixed, quests: [...questCards.map((q) => ({ ...q, scenario: true })), ...others.map((q) => ({ ...q, scenario: false }))] });
    setPlayers(mixed.map((role, i) => ({ name: players[i]?.name || "", role: auto ? "" : role })));
    changeCount(mixed.length);
  };
  const changeCount = (n) => setTimes(defaultTimes(n, edited ? times[0] : new Date()));

  async function launch(event) {
    event.preventDefault();
    try {
      setBusy(true);
      if (!auto && password.length < 4) throw new GameError("Le mot de passe du MJ doit avoir au moins 4 caractères.");
      if (!auto && password !== again) throw new GameError("Les deux mots de passe sont différents.");
      if (filled.length < 6 || filled.length > 20) throw new GameError("Il faut de 6 à 20 joueurs.");
      if (auto && !hidden) throw new GameError("Choisis un scénario : sans MJ, les rôles sont tirés au sort et restent cachés.");
      if (auto && filled.length !== hidden.roles.length) throw new GameError(`Ce scénario a ${hidden.roles.length} rôles : il faut ${hidden.roles.length} joueurs (tu en as ${filled.length}).`);
      if (!auto && filled.some((p) => !p.role)) throw new GameError("Chaque joueur a besoin d'un rôle.");
      const names = filled.map((p) => p.name.trim().toLocaleLowerCase("fr"));
      if (new Set(names).size !== names.length) throw new GameError("Deux joueurs ont le même nom.");
      if (host && !window.confirm("Une partie existe déjà dans ce navigateur. La remplacer ? Sauvegarde-la d'abord si besoin.")) return;
      // sans MJ, le symbole de meute est tiré au sort : personne ne le voit avant sa carte, et seuls les loups en ont un
      const state = newState({
        code: newCode(), gm: auto ? null : await hashSecret(password), auto, symbol: auto ? suggestSymbol({ auto }) : symbol, scenario, quests: auto ? hidden.quests : [],
        bells: bellTimes(edited ? times : defaultTimes(filled.length), auto).map((at, i) => ({ id: "b" + (i + 1), label: LABELS[i], at })),
        players: auto
          ? shuffled(hidden.roles).map((role, i) => ({ name: filled[i].name.trim(), role })) // tirage au lancement : personne ne voit qui a quoi
          : filled.map((p) => ({ name: p.name.trim(), role: p.role })),
      });
      startNewGame(state);
      go("#/salle");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <main className="game">
      <header className="bar"><h1>Démarrer une partie</h1><a href="#/">Retour</a></header>
      <form onSubmit={launch}>
        <section className="panel">
          <h2>1. {auto ? "Partie sans MJ" : "Mot de passe du MJ"}</h2>
          <label className="inline"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); setHidden(null); setPlayers((list) => list.map((p) => ({ ...p, role: "" }))); }} /> Jouer sans maître du jeu (bêta)</label>
          {auto ? (
            <p className="warn">Bêta, à tester. L'ordinateur sonne les cloches et résout les manches tout seul, avec des choix par défaut. Il propose aussi 2 quêtes à chaque cloche : le groupe choisit, joue et note le résultat sur la salle, et l'app gère bonus et avantages. Il n'y a ni Vif d'or, ni corrections possibles, et pas de tableau du MJ. Tous les joueurs jouent : les rôles sont tirés au sort au lancement et cachés derrière les PIN, même pour toi. Mais la partie ne peut pas être réparée en cas d'erreur.</p>
          ) : (
            <>
              <p className="muted">Il protège le tableau du MJ pendant toute la partie. Ce n'est pas une sécurité forte : garde cet écran loin des joueurs.</p>
              <div className="fields">
                <label>Mot de passe<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></label>
                <label>Encore une fois<input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></label>
              </div>
            </>
          )}
        </section>
        <section className="panel">
          <h2>2. Joueurs et rôles</h2>
          <div className="row"><button type="button" className="secondary" onClick={() => setPicking(true)}>Charger un scénario…</button></div>
          {picking && <ScenarioPicker scenarios={scenarios} auto={auto} onClose={() => setPicking(false)} onPick={(i) => { loadScenario(i); setPicking(false); }} />}
          {auto && hidden && <p className="ok">Scénario : {hidden.label}. Tape les {hidden.roles.length} noms. Les rôles seront tirés au sort au lancement et resteront cachés.</p>}
          {auto && !hidden && <p className="muted">Choisis un scénario : sans MJ, les rôles sont tirés au sort et personne ne les voit avant sa carte.</p>}
          {!auto && <p className="muted">Remplit les rôles et les mélange. Tape ensuite les noms, ou change un rôle à la main.</p>}
          {unused.length > 0 && (
            <div className="row" role="group" aria-label="Joueurs déjà venus">
              <small className="muted">Déjà venus :</small>
              {unused.map((n) => <button type="button" key={n} className="secondary tiny" onClick={() => pickName(n)}>+ {n}</button>)}
            </div>
          )}
          {players.map((p, i) => (
            <div className="row player-row" key={i}>
              <input placeholder={`Joueur ${i + 1}`} value={p.name} maxLength={40} onChange={(e) => set(i, { name: e.target.value })} aria-label={`Nom du joueur ${i + 1}`} />
              {!auto && (
                <select value={p.role} onChange={(e) => set(i, { role: e.target.value })} aria-label={`Rôle du joueur ${i + 1}`}>
                  <option value="">Rôle…</option>
                  {roleNames.map((r) => <option key={r}>{r}</option>)}
                </select>
              )}
              {!auto && <button type="button" className="tiny secondary" aria-label={`Retirer le joueur ${i + 1}`} onClick={() => { setPlayers(players.filter((_, j) => j !== i)); changeCount(players.length - 1); }}>Retirer</button>}
            </div>
          ))}
          {!auto && <div className="row">
            <button type="button" className="secondary" disabled={players.length >= 20} onClick={() => { setPlayers([...players, { name: "", role: "" }]); changeCount(players.length + 1); }}>+ Joueur</button>
            <button type="button" className="secondary" onClick={shuffle}>Mélanger les rôles choisis</button>
          </div>}
          {!auto && <p className="muted">Choisis les rôles du scénario (voir les règles), puis mélange-les entre les noms. Les joueurs verront leur rôle avec leur PIN.</p>}
          {warnings.map((w) => <p className="warn" key={w}>{w}</p>)}
        </section>
        <section className="panel">
          <h2>3. Horaire des cloches et symbole</h2>
          <div className="fields">
            {times.map((t, i) => (
              <label key={i}>{LABELS[i]}<input type="time" value={t} onChange={(e) => { setEdited(true); setTimes(times.map((x, j) => (j === i ? e.target.value : x))); }} /></label>
            ))}
            {auto ? <p className="muted wide">Le symbole de meute est tiré au sort dans une liste de l'application (geste ou phrase de code). Seuls les loups le verront.</p> : (
              <div className="wide">
                <label>Symbole de meute (visible des loups, et des rôles de confusion à qui tu le donnes)<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Ex. : phrase de code « la lune est belle ce soir »" /></label>
                <button type="button" className="secondary" onClick={() => setSymbol(suggestSymbol({ not: symbol }))}>💡 Suggérer un symbole</button>
              </div>
            )}
          </div>
          <p className="muted">{auto ? "Sans MJ, chaque cloche résout la manche, puis propose 2 quêtes (une seule quête, à l'intervention 3, à moins de 7 joueurs)." : "Moins de 7 joueurs : une seule quête, à l'intervention 3. Tu peux décaler les cloches pendant la partie."}</p>
        </section>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? "Préparation…" : "Lancer la partie"}</button>
      </form>
    </main>
  );
}
