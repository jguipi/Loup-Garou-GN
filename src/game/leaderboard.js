// Classement à long terme : une ligne par partie terminée, gardée dans IndexedDB (clé "leaderboard") sur l'ordinateur hôte.
// Les totaux se recalculent depuis les lignes : terminer deux fois la même partie, ou la rouvrir, ne compte rien en double.
// Les joueurs récurrents se reconnaissent à leur nom (sans majuscules ni espaces en trop).
import { kvGet, kvPut } from "./db.js";
import { endingView, isActive, liveEvents } from "./engine.js";
import { ROLE_POWERS, SOLO_ROLES } from "./rules.js";

const KEY = "leaderboard";
const norm = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
export const gameId = (state) => `${state.config.code}-${state.config.started}`;

// La ligne de cette partie, ou null tant qu'elle n'est pas terminée (ou si elle est interrompue : personne ne gagne).
export function gameRecord(state) {
  const { winner, solos = [] } = state.conclusion;
  if (!winner || winner === "unknown" || !endingView(state)) return null;
  const events = liveEvents(state);
  const wolfId = (id) => state.players.find((p) => p.id === id)?.camp === "wolf";
  return {
    id: gameId(state), date: state.config.started, result: winner, scenario: state.config.scenario || "",
    players: state.players.map((p) => {
      const before = (kind) => events.find((e) => e.kind === kind && e.target === p.id)?.before; // rôle et camp de départ
      const won = solos.includes(p.id)
        || (winner === "village" && p.camp === "village" && !SOLO_ROLES.includes(p.role))
        || (winner === "wolf" && p.camp === "wolf")
        || (winner === "white" && p.role === "Loup blanc")
        || (winner === "flute" && p.role === "Joueur de flûte");
      const startWolf = (before("camp") ?? p.camp) === "wolf";
      // Ce que le joueur a fait : pouvoirs joués, tirs du Chasseur, votes du village, blocages subis. Rien d'écrit quand c'est zéro.
      const made = events.filter((e) => e.actor === p.id && e.data?.power);
      const powers = made.reduce((n, e) => ({ ...n, [e.data.power]: (n[e.data.power] || 0) + 1 }), {});
      const shots = made.filter((e) => e.data.power === "tir").flatMap((e) => e.data.targets || []);
      const ballots = startWolf ? [] : events.filter((e) => e.kind === "vote" && e.actor === p.id); // le vote d'un loup ne dit rien de son flair
      const blocked = events.filter((e) => e.data?.power === "bloque" && e.data.targets?.includes(p.id)).length;
      return {
        name: p.name.trim(), role: before("role") ?? p.role, wolf: startWolf, won, survived: isActive(state, p.id),
        ...(Object.keys(powers).length && { powers }),
        ...(shots.length && { shots: { total: shots.length, wolves: shots.filter(wolfId).length } }),
        ...(ballots.length && { votes: { total: ballots.length, wolves: ballots.filter((e) => wolfId(e.target)).length } }),
        ...(blocked && { blocked }),
      };
    }),
  };
}

// Classement : victoires d'abord, puis part de victoires. roles = rôle de départ, avec le nombre de victoires.
// Les vieilles lignes n'ont pas powers, shots, votes, blocked ni survived : ces totaux ne les comptent pas.
export function standings(records) {
  const by = new Map();
  for (const game of records) for (const p of game.players) {
    const s = by.get(norm(p.name)) || { name: p.name, games: 0, wins: 0, losses: 0, wolf: 0, roles: {}, powers: {}, shots: { total: 0, wolves: 0 }, votes: { total: 0, wolves: 0 }, blocked: 0, survived: 0, tracked: 0 };
    s.name = p.name; // la graphie la plus récente
    s.games++; s[p.won ? "wins" : "losses"]++;
    if (p.wolf) s.wolf++;
    const role = (s.roles[p.role] ||= { games: 0, wins: 0 });
    role.games++; if (p.won) role.wins++;
    for (const [power, n] of Object.entries(p.powers || {})) s.powers[power] = (s.powers[power] || 0) + n;
    for (const k of ["shots", "votes"]) for (const f of ["total", "wolves"]) s[k][f] += p[k]?.[f] || 0;
    s.blocked += p.blocked || 0;
    if (typeof p.survived === "boolean") { s.tracked++; if (p.survived) s.survived++; }
    by.set(norm(p.name), s);
  }
  return [...by.values()].sort((a, b) => b.wins - a.wins || b.wins / b.games - a.wins / a.games || b.games - a.games || a.name.localeCompare(b.name, "fr"));
}

// Nom lisible d'un pouvoir (ROLE_POWERS), sans la précision entre parenthèses.
const POWER_LABELS = { vif: "Vif d'or", ...Object.fromEntries(Object.values(ROLE_POWERS).flat().map((x) => [x.key, x.label.replace(/ \(.*\)$/, "")])) };
export const powerLabel = (key) => POWER_LABELS[key] || key;

// Tableaux de bord : rôles (parties, victoires), pouvoirs par rôle et par joueur, scénarios (parties, issue, gagnants).
export function insights(records) {
  const roles = {}, powerUse = {}, scenarios = {};
  for (const game of records) {
    const sc = (scenarios[game.scenario || "Non renseigné"] ||= { name: game.scenario || "Non renseigné", games: 0, results: { village: 0, wolf: 0, solo: 0 }, winners: {} });
    sc.games++; sc.results[game.result === "village" ? "village" : game.result === "wolf" ? "wolf" : "solo"]++;
    for (const p of game.players) {
      const r = (roles[p.role] ||= { role: p.role, games: 0, wins: 0 });
      r.games++; if (p.won) { r.wins++; sc.winners[p.name] = (sc.winners[p.name] || 0) + 1; }
      for (const [power, n] of Object.entries(p.powers || {})) {
        const u = (powerUse[`${p.role}|${power}`] ||= { role: p.role, power, count: 0, by: {} });
        u.count += n; u.by[p.name] = (u.by[p.name] || 0) + n;
      }
    }
  }
  return {
    roles: Object.values(roles).sort((a, b) => b.games - a.games || a.role.localeCompare(b.role, "fr")),
    powerUse: Object.values(powerUse).sort((a, b) => b.count - a.count),
    scenarios: Object.values(scenarios).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, "fr")),
  };
}

// Les parties d'un joueur, de la plus ancienne à la plus récente.
export const history = (records, name) => records.flatMap((g) => g.players.filter((p) => norm(p.name) === norm(name)).map((p) => ({ id: g.id, date: g.date, ...p })));

// Issue des parties : village, loups, solitaire (Loup blanc ou Joueur de flûte seul).
export function resultShares(records) {
  const count = (...results) => records.filter((g) => results.includes(g.result)).length;
  return { village: count("village"), wolf: count("wolf"), solo: count("white", "flute") };
}

export const loadRecords = async () => (await kvGet(KEY)) || [];

// ---------- fichier classement.json ----------
// Même forme pour l'export du MJ, l'import et le fichier publié avec le site (public/classement.json).
const text = (v) => typeof v === "string";
export function parseExport(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { /* traité plus bas */ }
  const ok = data?.version === 1 && Array.isArray(data.games) && data.games.every((g) => text(g?.id) && text(g.date) && text(g.result)
    && Array.isArray(g.players) && g.players.every((p) => text(p?.name) && text(p.role) && typeof p.won === "boolean" && typeof p.wolf === "boolean"));
  if (!ok) throw new Error("Ce fichier n'est pas un classement.");
  return data.games;
}
// Lien « nouvelle issue » GitHub avec la partie déjà dans le texte : pas de jeton, pas de serveur. Le workflow Classement
// (déclencheur issues) la fusionne et ouvre une pull request. null si le lien serait trop long pour GitHub (~8 000 caractères).
export const REPO_URL = "https://github.com/jguipi/Loup-Garou-GN";
export function publishUrl(record) {
  const json = JSON.stringify({ version: 1, games: [record] });
  const body = `\`\`\`json\n${json}\n\`\`\`\n\nUne partie à publier dans le classement. Les noms des joueurs seront publics : vérifie-les avant d'envoyer.`;
  const url = `${REPO_URL}/issues/new?title=${encodeURIComponent(`Classement : ${record.id}`)}&body=${encodeURIComponent(body)}`;
  return url.length <= 7500 ? url : null;
}
export const exportFile = (games) => JSON.stringify({ version: 1, games }, null, 2) + "\n";
// Fusion par identifiant de partie : dans `later`, une ligne remplace celle de `base`. Rejouer la même fusion ne change rien.
export const mergeRecords = (base, later) =>
  [...new Map([...base, ...later].map((g) => [g.id, g])).values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

// Le fichier publié avec le site, lu depuis /jeu/. Absent ou illisible (hors ligne, dev) : pas de parties publiées.
export async function loadPublished() {
  try { return parseExport(await (await fetch("../classement.json", { signal: AbortSignal.timeout(8000) })).text()); } catch { return []; } // réseau lent : on n'attend pas plus de 8 s
}
// Ce que montre la page : les parties publiées, plus celles de cet ordinateur (qui priment).
export const loadAll = async () => mergeRecords(await loadPublished(), await loadRecords());

// Ajoute les parties d'un fichier exporté aux parties de cet ordinateur. Rend le nombre de parties lues.
export async function importRecords(file) {
  const games = parseExport(await file.text());
  await kvPut(KEY, mergeRecords(await loadRecords(), games));
  globalThis.dispatchEvent?.(new Event("leaderboard"));
  return games.length;
}
export const clearRecords = async () => { await kvPut(KEY, []); globalThis.dispatchEvent?.(new Event("leaderboard")); };

// Met le classement à jour pour cette partie. Les écritures se font une par une (lecture, puis écriture).
let queue = Promise.resolve();
export function syncGame(state) {
  queue = queue.then(async () => {
    const record = gameRecord(state), id = gameId(state);
    const all = await loadRecords();
    if (JSON.stringify(all.find((g) => g.id === id) ?? null) === JSON.stringify(record)) return;
    await kvPut(KEY, mergeRecords(all.filter((g) => g.id !== id), record ? [record] : []));
    globalThis.dispatchEvent?.(new Event("leaderboard"));
  });
  return queue;
}
