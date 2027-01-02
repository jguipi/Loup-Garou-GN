// Moteur de la partie. Fonctions pures : (état, commande) -> nouvel état, ou GameError.
// L'état est un journal d'événements. Vies, votes et quotas se recalculent, rien n'est stocké en double.
import { HOSTILE_ROLES, MAX_LIVES, PHASES, REWARD_TARGET, RESULTS, VIF_BONUSES, WOLF_ADVANTAGES, defaultCamp, isDuel, powersOf, roleKey } from "./rules.js";
import { clock, minutesSince, narrate } from "./narrate.js";
import { suggestSymbol } from "./symbols.js";

export class GameError extends Error {}
const fail = (message) => { throw new GameError(message); };

export const defaultEnv = { now: () => new Date().toISOString(), id: () => crypto.randomUUID(), rng: Math.random };

// auto : partie sans MJ (bêta). L'app résout les manches à la cloche, voir auto.js. quests : les quêtes du scénario qu'elle tire au sort.
export function newState({ code, gm, bells, ballots = 1, confessionLimit = 2, confessionSeconds = 15, symbol = "", auto = false, scenario = "", quests = [], players }, env = defaultEnv) {
  return {
    version: 2,
    config: { code, gm, bells, ballots, confessionLimit, confessionSeconds, symbol, auto, scenario, quests, started: env.now() },
    phase: "1",
    control: { voteOpen: true, actionsOpen: true, confessionalOpen: true, resolving: false, pausedAt: null, brouillard: 0 },
    rung: bells.slice(0, 1).map((b) => b.id), // l'intervention 1 (le jeu commence) a lieu au lancement
    players: players.map((p) => ({
      id: env.id(), name: p.name, role: p.role, camp: p.camp || defaultCamp(p.role),
      notes: "", mission: p.mission || "", pin: null, noVote: false, charmed: false, fakeSymbol: false,
    })),
    events: [],
    conclusion: { winner: "", notes: "", solos: [] },
    ending: null, // le MJ a terminé la partie : { message, info, reveal }. Absent des vieilles sauvegardes, lu comme null.
  };
}

// ---------- lecture ----------

const liveCache = new WeakMap();
export function liveEvents(state) {
  let cached = liveCache.get(state.events);
  if (!cached) {
    const voided = new Set(state.events.filter((e) => e.kind === "void").map((e) => e.ref));
    cached = state.events.filter((e) => e.kind !== "void" && !voided.has(e.id));
    liveCache.set(state.events, cached);
  }
  return cached;
}
export const player = (state, id) => state.players.find((p) => p.id === id);
export const lives = (state, id) => MAX_LIVES + liveEvents(state).filter((e) => e.target === id).reduce((n, e) => n + e.delta, 0);
export const isActive = (state, id) => lives(state, id) > 0;
export const isWolf = (state, id) => player(state, id)?.camp === "wolf";

export function tally(state, phase = state.phase) {
  const votes = new Map();
  liveEvents(state).filter((e) => e.phase === phase && e.kind === "vote")
    .forEach((e) => votes.set(e.target, (votes.get(e.target) || 0) + e.weight));
  return [...votes].sort((a, b) => b[1] - a[1]);
}
export const voters = (state, phase = state.phase) =>
  [...new Set(liveEvents(state).filter((e) => e.phase === phase && e.kind === "vote" && e.actor).map((e) => e.actor))];

export function ballotsLeft(state, actor) {
  const used = liveEvents(state).filter((e) => e.kind === "vote" && e.actor === actor && e.phase === state.phase).length;
  return Math.max(0, state.config.ballots - used);
}

const pairOf = (phase) => Math.ceil(Number(phase) / 2);
export function powerLeft(state, actor, power) {
  const mine = liveEvents(state).filter((e) => e.actor === actor && e.data?.power === power.key);
  const scope = {
    manche: (e) => e.phase === state.phase,
    pair: (e) => pairOf(e.phase) === pairOf(state.phase),
    game: () => true,
  }[power.quota.per];
  const granted = liveEvents(state).filter((e) => e.kind === "grant" && e.target === actor && e.data?.power === power.key).length;
  // L'Infect convertit « au lieu d'une attaque » : chaque conversion use une carte Attaque.
  const swapped = power.key === "attaque" ? liveEvents(state).filter((e) => e.actor === actor && e.data?.power === "infect").length : 0;
  return power.quota.max + granted - mine.filter(scope).length - swapped;
}

// L'autre amoureux de ce joueur (désigné par Cupidon), ou null.
export function loverOf(state, id) {
  const pair = liveEvents(state).find((e) => e.data?.power === "cupidon")?.data.targets;
  return pair?.includes(id) ? player(state, pair.find((t) => t !== id)) : null;
}

export const confessionsOf = (state, actor) => liveEvents(state).filter((e) => e.kind === "confession" && e.actor === actor);
export function confessionsLeft(state, actor) {
  const limit = state.config.confessionLimit;
  return limit > 0 ? Math.max(0, limit - confessionsOf(state, actor).length) : Infinity;
}

export const inbox = (state, id) => liveEvents(state).filter((e) => e.kind === "answer" && e.target === id);
export const announcements = (state) => liveEvents(state).filter((e) => e.kind === "announce");
export const rumors = (state) => liveEvents(state).filter((e) => e.kind === "rumor");

export function nextBell(state) {
  return state.config.bells.filter((b) => !state.rung.includes(b.id)).sort((a, b) => a.at.localeCompare(b.at))[0] || null;
}

// Les pouvoirs que ce joueur peut jouer maintenant, avec ce qu'il lui reste.
export function availablePowers(state, id) {
  const p = player(state, id);
  if (!p) return [];
  const alive = isActive(state, id);
  return powersOf(p.role).map((power) => {
    let reason = "";
    if (power.ghostOnly) {
      if (alive) reason = "Disponible seulement une fois éliminé.";
    } else if (!alive) reason = "Les fantômes n'ont plus de pouvoir.";
    else if (!state.control.actionsOpen) reason = "Les actions sont fermées.";
    const left = powerLeft(state, id, power);
    if (!reason && left <= 0) reason = power.quota.per === "manche" ? "Déjà utilisé cette manche." : power.quota.per === "pair" ? "Déjà utilisé pour ces deux manches." : "Plus de charge.";
    return { ...power, left, reason };
  });
}

// Le Vif d'or dure toute la partie : un seul porteur, une seule utilisation.
export function vif(state) {
  const award = liveEvents(state).find((e) => e.kind === "vif");
  const used = award && liveEvents(state).find((e) => e.data?.power === "vif");
  return { holder: award?.target || null, award: award || null, used: used || null };
}

// Partie sans MJ : la quête de la dernière cloche, dérivée du journal (événements « quest »).
// applies : la manche dont la résolution applique le bonus ou l'avantage. open : on peut encore choisir, noter, voter.
// voters : qui doit encore décider en secret (loups après un échec, équipe gagnante d'un duel).
export const rewardWolves = (state) => state.players.filter((p) => p.camp === "wolf" && p.role !== "Loup dormant" && isActive(state, p.id));
export function currentQuest(state) {
  const all = liveEvents(state).filter((e) => e.kind === "quest");
  const start = all.findLast((e) => e.data.step === "propose");
  if (!start) return null;
  const mine = all.filter((e) => e.data.n === start.data.n);
  const step = (k) => mine.findLast((e) => e.data.step === k)?.data || null;
  const card = (name) => (state.config.quests || []).find((q) => q.name === name);
  const pick = step("pick"), result = step("result"), reward = step("reward");
  const picked = pick ? card(pick.name) : null;
  const duel = isDuel(picked);
  const applies = String(Number(start.phase) + 1);
  let voters = [];
  if (result && duel) voters = pick.teams[result.team];
  else if (result && !result.success) voters = rewardWolves(state).map((p) => p.id);
  const votes = [...new Map(mine.filter((e) => e.data.step === "vote" && voters.includes(e.actor)).map((e) => [e.actor, e])).values()];
  return {
    n: start.data.n, applies, options: start.data.options.map(card).filter(Boolean), picked, duel, teams: pick?.teams || null,
    result, reward, bonus: step("bonus"), voters, votes,
    open: state.phase === applies && !state.control.resolving && !state.conclusion.winner,
  };
}
// Ce que ce joueur a à faire pour la quête, en secret : voter (loup ou membre de l'équipe gagnante), ou choisir son bonus.
export function questTask(state, id) {
  const q = currentQuest(state);
  if (!q?.open || !q.reward && !q.voters.includes(id)) return null;
  if (!q.reward) return { kind: q.duel ? "team" : "wolf", quest: q, mine: q.votes.find((e) => e.actor === id) || null };
  if (q.reward.to === id && !q.bonus && isActive(state, id)) return { kind: "bonus", quest: q };
  return null;
}

// Fin de partie montrée à tous (salle, écran de la maison). Texte du MJ seulement, les rôles ne sortent que si reveal.
// Partie sans MJ : pas de commande endGame, le résultat posé par l'app suffit.
export function endingView(state) {
  const { winner, notes } = state.conclusion, e = state.ending;
  if (!e && !(state.config.auto && winner)) return null;
  const reveal = e ? e.reveal : true;
  return {
    result: RESULTS[winner] || "", message: e?.message || "", info: e ? e.info : notes,
    solos: reveal ? soloNames(state) : [],
    reveal: reveal ? state.players.map((p) => ({ id: p.id, name: p.name, role: p.role, alive: isActive(state, p.id) })) : null,
  };
}

// Déroulement de la partie : les cloches (horaires et libellés sont publics), lesquelles ont sonné.
export const timeline = (state) => ({
  bells: state.config.bells.map((b) => ({ id: b.id, label: b.label, at: b.at, done: state.rung.includes(b.id) })),
  phase: state.phase,
  resolving: state.control.resolving,
  ended: !!endingView(state), // partie sans MJ : la cloche finale laisse resolving à true, la fin prime
});

// Ce que l'écran de la maison a le droit de voir : jamais un rôle, un camp, un PIN, un vote ou une action.
export function publicView(state) {
  const bell = nextBell(state);
  const c = state.control;
  return {
    phase: state.phase,
    control: { voteOpen: c.voteOpen, actionsOpen: c.actionsOpen, confessionalOpen: c.confessionalOpen, resolving: c.resolving, pausedAt: c.pausedAt },
    bell: bell ? { label: bell.label.split(":")[0], at: bell.at } : null,
    timeline: timeline(state),
    ending: endingView(state),
    players: state.players.map((p) => ({ id: p.id, name: p.name, lives: lives(state, p.id) })),
    announcements: announcements(state).slice(-10).map((e) => ({ id: e.id, time: e.time, detail: e.detail })),
    confessions: liveEvents(state).filter((e) => e.kind === "confession").length,
  };
}

const lastLoss = (state, id) => liveEvents(state).filter((e) => e.kind === "loss" && e.target === id).at(-1);
const eliminatedBy = (state, cause) => state.players.filter((p) => !isActive(state, p.id) && lastLoss(state, p.id)?.data?.cause === cause);

// Partie sans loup : le village gagne quand les menaces solitaires sont éliminées, ou en limitant les innocents tués par le vote.
function noWolfCheck(state) {
  const threats = state.players.filter((p) => HOSTILE_ROLES.includes(p.role));
  if (threats.length) return threats.every((p) => !isActive(state, p.id)) ? { winner: "village", text: "Toutes les menaces solitaires sont éliminées : victoire du village." } : NO_WIN;
  const innocents = eliminatedBy(state, "vote").filter((p) => p.role !== "Bouffon").length;
  return innocents > 2 ? { winner: "unknown", text: `${innocents} innocents éliminés par le vote : le village a perdu (il n'y a aucun loup).` } : NO_WIN;
}
const NO_WIN = { winner: "", text: "" };

export const soloNames = (state) => (state.conclusion.solos || []).map((id) => player(state, id)?.name).filter(Boolean);

// Objectifs des rôles solitaires déjà atteints. Le MJ confirme, et coche les gagnants dans l'onglet Fin.
// needsActive : le joueur doit encore être actif au conseil final.
export function soloWins(state) {
  const out = [];
  const by = (cause) => eliminatedBy(state, cause).map((p) => p.id);
  const fire = by("fire");
  for (const p of state.players) {
    if (p.role === "Bouffon" && by("vote").includes(p.id)) out.push({ id: p.id, text: `${p.name} (Bouffon) a été éliminé(e) par le vote : il gagne.` });
    if (p.role === "Pyromane" && fire.length >= 3) out.push({ id: p.id, text: `L'Embrasement a éliminé ${fire.length} joueurs : ${p.name} (Pyromane) gagne.` });
    if (p.role === "Tueur masqué") {
      const hits = liveEvents(state).filter((e) => e.kind === "loss" && e.data?.by === p.id).length;
      if (hits >= 3) out.push({ id: p.id, needsActive: true, text: `${p.name} (Tueur masqué) a fait perdre ${hits} vies : il gagne s'il est encore actif au conseil final.` });
    }
    if (p.role === "Prophète") {
      const right = liveEvents(state).filter((e) => e.actor === p.id && e.data?.power === "prophetie"
        && liveEvents(state).some((l) => l.kind === "loss" && l.data?.cause === "vote" && l.phase === e.phase && l.target === e.target)).length;
      if (right >= 2) out.push({ id: p.id, text: `${p.name} (Prophète) a prédit ${right} votes : il gagne.` });
    }
  }
  return out;
}
export const soloHints = (state) => soloWins(state).map((w) => w.text);

// Victoire atteinte : { winner (clé de RESULTS, "" si aucune), text }.
export function winCheck(state) {
  const active = state.players.filter((p) => isActive(state, p.id));
  const wolves = active.filter((p) => p.camp === "wolf");
  const flute = state.players.find((p) => p.role === "Joueur de flûte" && isActive(state, p.id));
  const others = active.filter((p) => p !== flute);
  if (flute && others.length && others.every((p) => p.charmed)) return { winner: "flute", text: "Le Joueur de flûte a charmé tous les autres joueurs actifs." };
  if (!state.players.some((p) => p.camp === "wolf")) return noWolfCheck(state);
  if (!wolves.length) return { winner: "village", text: "Plus aucun loup actif : victoire du village." };
  if (wolves.length >= active.length - wolves.length) return { winner: "wolf", text: "Autant de loups que de non-loups actifs : victoire des loups." };
  if (wolves.length === 1 && wolves[0].role === "Loup blanc") return { winner: "white", text: "Le Loup blanc est le dernier loup actif : il gagne seul." };
  return NO_WIN;
}
export const winHint = (state) => winCheck(state).text;

// Décompte du conseil final quand aucun camp n'a gagné avant (fin de game.md, section 5) : { winner, text }.
export function finalCount(state) {
  const wolves = state.players.filter((p) => p.camp === "wolf");
  if (wolves.length) {
    const lost = wolves.reduce((n, p) => n + MAX_LIVES - lives(state, p.id), 0);
    return lost * 2 > wolves.length * MAX_LIVES
      ? { winner: "village", text: "Les loups ont perdu plus de la moitié de leurs vies : victoire du village." }
      : { winner: "wolf", text: "Les loups n'ont pas perdu plus de la moitié de leurs vies : victoire des loups." };
  }
  return state.players.filter((p) => isActive(state, p.id)).length * 2 > state.players.length
    ? { winner: "village", text: "Plus de la moitié des joueurs sont encore actifs : victoire du village." }
    : { winner: "unknown", text: "Moins de la moitié des joueurs sont encore actifs : aucun camp ne gagne." };
}

// Réponse conseillée à une enquête de Voyante ou d'Ivrogne. Le MJ peut toujours la changer.
export function suggestInvestigation(state, askerId, targetId, env = defaultEnv) {
  const asker = player(state, askerId), target = player(state, targetId);
  const why = [];
  if (asker?.role === "Ivrogne" || asker?.role === "Loup dormant") return { answer: env.rng() < 0.5 ? "LOUP" : "PAS LOUP", why: ["Ivrogne : réponse au hasard."] };
  let wolf = target.camp === "wolf";
  if (target.role === "Reclus" || target.role === "Bouffon") { wolf = true; why.push(`${target.role} : toujours LOUP.`); }
  if (target.role === "Espion") why.push("Espion : parfois LOUP, à ton choix.");
  if (wolf && target.role !== "Reclus" && target.role !== "Bouffon" && state.control.brouillard > 0) { wolf = false; why.push("Brouillard actif : PAS LOUP."); }
  const troubled = liveEvents(state).some((e) => e.data?.power === "trouble" && e.phase === state.phase && e.data.targets.includes(targetId));
  if (troubled) { wolf = !wolf; why.push("Trouble-fête : réponse inversée."); }
  return { answer: wolf ? "LOUP" : "PAS LOUP", why };
}

// Tout ce que le MJ doit regarder pour résoudre une manche, dans l'ordre des règles.
export function resolveView(state, phase = state.phase) {
  const ev = liveEvents(state).filter((e) => e.phase === phase);
  const byPower = (...keys) => ev.filter((e) => keys.includes(e.data?.power));
  const answered = new Set(liveEvents(state).filter((e) => e.kind === "answer").map((e) => e.data?.re));
  const powers = (keys) => byPower(...keys);
  const chain = [];
  const loves = liveEvents(state).find((e) => e.data?.power === "cupidon");
  if (loves) {
    const [a, b] = loves.data.targets;
    for (const [dead, other] of [[a, b], [b, a]]) {
      // Le lien ne joue qu'une fois par partie, même si le mort l'est depuis des manches (évité par une immunité : compte aussi).
      const alreadyHit = liveEvents(state).some((e) => e.target === other && ["loss", "avoided"].includes(e.kind) && /amoureux/i.test(e.detail));
      if (lives(state, dead) === 0 && lives(state, other) > 0 && !alreadyHit)
        chain.push({ text: `${player(state, dead).name} est éliminé(e). Son amoureux(se) ${player(state, other).name} perd 1 vie.`, cmd: { type: "record", kind: "loss", target: other, cause: "lovers", detail: "Lien des amoureux" } });
    }
  }
  const model = liveEvents(state).find((e) => e.data?.power === "modele");
  if (model && lives(state, model.data.targets[0]) === 0) {
    const child = player(state, model.actor);
    if (child.camp !== "wolf" && lives(state, child.id) > 0) chain.push({ text: `Le modèle de ${child.name} est éliminé. L'Enfant sauvage devient loup.`, cmd: { type: "setCamp", id: child.id, camp: "wolf" } });
  }
  const fire = ev.find((e) => e.data?.power === "embrasement");
  if (fire) {
    const marked = new Set(liveEvents(state).filter((e) => e.actor === fire.actor && e.data?.power === "marque").flatMap((e) => e.data.targets));
    for (const id of marked) {
      const hit = ev.some((e) => e.kind === "loss" && e.target === id && e.data?.cause === "fire");
      if (isActive(state, id) && !hit) chain.push({ text: `Embrasement : ${player(state, id).name} est marqué(e) et perd 1 vie.`, cmd: { type: "record", kind: "loss", target: id, cause: "fire", detail: "Embrasement" } });
    }
  }
  for (const hunter of state.players.filter((p) => p.role === "Chasseur" && lives(state, p.id) === 0)) {
    const shot = liveEvents(state).some((e) => e.data?.power === "tir" && e.actor === hunter.id);
    if (!shot) chain.push({ text: `${hunter.name} (Chasseur) est éliminé(e). Il ou elle doit tirer sur quelqu'un.` });
  }
  // Vue MJ seulement : qui est bloqué cette manche, et par qui. Le moteur n'empêche rien, pour ne pas prévenir le joueur.
  const blockedBy = {};
  for (const e of powers(["bloque"])) for (const t of e.data.targets) blockedBy[t] = e.actorName;
  return {
    protections: ev.filter((e) => e.kind === "protection"),
    blocks: powers(["bloque"]),
    blockedBy,
    attacks: ev.filter((e) => e.kind === "attack"),
    actions: powers(["soin", "poison", "corbeau", "tir", "infect", "charme", "trouble", "modele", "cupidon", "camp", "vif", "marque", "embrasement", "prophetie"]),
    votes: tally(state, phase),
    chain,
    infos: powers(["voyante", "renard", "espion", "gitane", "espionnage"]).map((e) => ({ event: e, done: answered.has(e.id) })),
    papers: ev.filter((e) => e.data?.power === "meute"),
    losses: ev.filter((e) => ["loss", "heal", "avoided"].includes(e.kind)),
  };
}

// ---------- commandes ----------

const rec = (state, env, kind, f = {}) => ({
  id: env.id(), time: env.now(), phase: state.phase, kind,
  actor: f.actor || null, target: f.target || null,
  actorName: player(state, f.actor)?.name || f.actorName || "Inconnu / MJ",
  targetName: player(state, f.target)?.name || "",
  detail: f.detail || "", delta: f.delta || 0, weight: f.weight || 1,
  ...(f.data ? { data: f.data } : {}), ...(f.ref ? { ref: f.ref } : {}),
  ...(f.before !== undefined ? { before: f.before, after: f.after } : {}),
});
const push = (state, event) => ({ ...state, events: [...state.events, event] });
const mapPlayer = (state, id, patch) => ({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
const needPlayer = (state, id) => player(state, id) || fail("Joueur introuvable.");

// ----- aides des quêtes sans MJ -----
const say = (state, env, text) => push(state, rec(state, env, "announce", { detail: text.slice(0, 500) }));
const tellTo = (state, env, target, text) => push(state, rec(state, env, "answer", { target, detail: text, data: { re: null } }));
const TEAM = ["A", "B"];
const teamNames = (state, ids) => ids.map((id) => player(state, id).name).join(", ");
const draw = (list, env) => list[Math.floor(env.rng() * list.length)];
function splitTeams(state, env) {
  const ids = state.players.map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(env.rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const half = Math.ceil(ids.length / 2);
  return [ids.slice(0, half), ids.slice(half)];
}
// La valeur la plus nommée, tirée au sort en cas d'égalité. null si la liste est vide.
function mostNamed(values, env) {
  const count = new Map();
  values.forEach((v) => count.set(v, (count.get(v) || 0) + 1));
  const best = Math.max(0, ...count.values());
  const top = [...count].filter(([, n]) => n === best).map(([v]) => v);
  return top.length ? draw(top, env) : null;
}
function openQuest(state) {
  const q = currentQuest(state) || fail("Aucune quête en cours.");
  if (!q.open) fail("Cette quête est terminée : la cloche a sonné.");
  return q;
}
function checkRewardTarget(state, actor, reward, target) {
  const need = REWARD_TARGET[reward];
  if (!need) return null;
  const t = target && player(state, target);
  if (!t || t.id === actor) fail("Choisis un autre joueur.");
  if (need === "active" && !isActive(state, t.id)) fail(`${t.name} est déjà éliminé(e).`);
  if (need === "ghost" && isActive(state, t.id)) fail("Le Voile levé vise un joueur éliminé.");
  return t.id;
}

// Compte les votes secrets de la quête et pose la récompense. Appelé quand tout le monde a voté, ou à la cloche.
// Avantages immédiats : Carte Attaque en plus, Brouillard, Mouchard. Veto et Silence agissent à la résolution (auto.js).
export function settleQuest(state, env = defaultEnv) {
  const q = currentQuest(state);
  if (!q?.result || q.reward || (!q.duel && q.result.success)) return state;
  const reward = (data, detail) => push(state, rec(state, env, "quest", { target: data.to || data.target || null, detail, data: { step: "reward", n: q.n, ...data } }));
  if (q.duel) {
    const to = mostNamed(q.votes.map((e) => e.data.target), env);
    if (!to) return reward({ none: true }, `Quête ${q.n} : personne n'a été choisi`);
    const next = reward({ to }, `Bonus de la quête ${q.n} pour ${player(state, to).name}`);
    return tellTo(next, env, to, q.open
      ? "L'équipe gagnante t'a choisi(e) en secret : choisis ton bonus dans l'onglet Mon pouvoir, avant la prochaine cloche."
      : "L'équipe gagnante t'avait choisi(e), mais la cloche a sonné avant la fin du vote : pas de bonus.");
  }
  const advantage = mostNamed(q.votes.map((e) => e.data.choice), env);
  if (!advantage) return reward({ none: true }, `Quête ${q.n} : les loups n'ont pas choisi d'avantage`);
  const backers = q.votes.filter((e) => e.data.choice === advantage);
  const target = REWARD_TARGET[advantage] ? mostNamed(backers.map((e) => e.data.target), env) : null;
  let next = reward({ advantage, target }, `Avantage des loups : ${advantage}${target ? " sur " + player(state, target).name : ""}`);
  const wolves = rewardWolves(next);
  if (advantage === "Carte Attaque en plus" && wolves.length) {
    const lucky = draw(wolves, env);
    next = push(next, rec(next, env, "grant", { target: lucky.id, detail: "Action en plus : attaque", data: { power: "attaque" } }));
    next = tellTo(next, env, lucky.id, "Avantage des loups : tu as une carte Attaque en plus.");
  }
  if (advantage === "Brouillard") next = { ...next, control: { ...next.control, brouillard: (next.control.brouillard || 0) + 1 } };
  if (advantage === "Mouchard") {
    const spy = backers.find((e) => e.data.target === target).actor;
    next = tellTo(next, env, spy, `Mouchard : ${player(state, target).name} est ${player(state, target).role}.`);
  }
  const text = `Avantage des loups : ${advantage}${target ? ` (${player(state, target).name})` : ""}.`;
  for (const w of wolves) next = tellTo(next, env, w.id, text);
  return next;
}

const COMMANDS = {
  vote(state, { actor, target }, env) {
    const a = needPlayer(state, actor), t = needPlayer(state, target);
    if (!state.control.voteOpen) fail("Le vote est fermé.");
    if (!isActive(state, actor)) fail("Un fantôme ne peut plus voter.");
    if (a.noVote) fail("Tu as perdu ton droit de vote.");
    if (!isActive(state, target)) fail(`${t.name} est déjà éliminé(e).`);
    if (actor === target) fail("Tu ne peux pas voter pour toi.");
    if (ballotsLeft(state, actor) <= 0) fail("Tu n'as plus de bulletin pour cette manche.");
    return push(state, rec(state, env, "vote", { actor, target }));
  },

  action(state, { actor, power: key, targets = [], choice, text }, env) {
    const p = needPlayer(state, actor);
    const power = availablePowers(state, actor).find((x) => x.key === key) || fail("Ce pouvoir n'est pas le tien.");
    if (power.reason) fail(power.reason);
    const [min, max] = Array.isArray(power.targets) ? power.targets : [power.targets, power.targets];
    if (targets.length < min || targets.length > max || new Set(targets).size !== targets.length) fail(`Choisis ${min === max ? min : `${min} à ${max}`} joueur(s) différents.`);
    targets.forEach((id) => { if (!isActive(state, id)) fail(`${needPlayer(state, id).name} est déjà éliminé(e).`); });
    if (key === "infect" && availablePowers(state, actor).find((x) => x.key === "attaque")?.left <= 0) fail("Convertir remplace une carte Attaque : tu n'en as plus.");
    if (key === "embrasement" && Number(state.phase) < 2) fail("L'Embrasement se lance à partir de la manche 2.");
    if (power.choices && !power.choices.some(([v]) => v === choice)) fail("Fais un choix.");
    if (power.text && !String(text || "").trim()) fail("Écris ta question.");
    if (key === "salvateur") {
      const mine = liveEvents(state).filter((e) => e.actor === actor && e.data?.power === "salvateur");
      const last = mine.filter((e) => Number(e.phase) === Number(state.phase) - 1).at(-1);
      if (last && last.data.targets[0] === targets[0]) fail("Pas deux manches de suite sur la même personne.");
      if (targets[0] === actor && mine.some((e) => e.data.targets[0] === actor)) fail("Tu ne peux te protéger qu'une seule fois.");
    } else if (targets.includes(actor) && key !== "cupidon") fail("Tu ne peux pas te viser.");
    const data = { power: key, targets, ...(choice ? { choice } : {}), ...(text ? { text: String(text).trim().slice(0, 300) } : {}) };
    const event = rec(state, env, power.kind || "power", { actor, target: targets[0], detail: power.label, data, ...(key === "camp" ? { before: p.camp, after: choice } : {}) });
    let next = push(state, event);
    if (key === "camp") next = mapPlayer(next, actor, { camp: choice });
    return next;
  },

  wolfPaper(state, { actor, found = [] }, env) {
    if (!isWolf(state, actor)) fail("Réservé aux loups.");
    if (state.phase !== "1" || state.control.resolving) fail("La deadline de la meute est passée.");
    if (found.length > 3 || found.includes(actor)) fail("Liste invalide.");
    return push(state, rec(state, env, "power", { actor, detail: "Papier de meute", data: { power: "meute", found } }));
  },

  rumor(state, { text }, env) {
    const clean = String(text || "").trim();
    if (!clean) fail("Écris une rumeur.");
    return push(state, rec(state, env, "rumor", { actorName: "Anonyme", detail: clean.slice(0, 280) }));
  },

  // La confession garde une photo de la situation du joueur à cet instant : sert au montage et au récap.
  confession(state, { actor, clipId, context = "libre", consent = true, seconds = 0 }, env) {
    const p = needPlayer(state, actor);
    const mine = liveEvents(state);
    const meta = {
      role: p.role, camp: p.camp, lives: lives(state, actor), manche: state.phase,
      votedFor: mine.filter((e) => e.kind === "vote" && e.actor === actor && e.phase === state.phase).map((e) => e.targetName),
      votesAgainst: mine.filter((e) => e.kind === "vote" && e.target === actor && e.phase === state.phase).reduce((n, e) => n + e.weight, 0),
      activePlayers: state.players.filter((q) => isActive(state, q.id)).length,
      minutesSinceStart: minutesSince(env.now(), state.config.started),
      justBefore: mine.filter((e) => ["loss", "heal", "avoided", "announce", "bell", "vif", "camp", "role", "rumor"].includes(e.kind) || (e.kind === "vote" && e.actor === actor)).slice(-5)
        .map((e) => ({ time: clock(e.time), text: narrate(e) })),
      consent: consent !== false, seconds: Math.round(seconds),
    };
    return push(state, rec(state, env, "confession", { actor, detail: context, data: { clipId, context, meta } }));
  },

  // Note du MJ sur un événement (ex. ce que dit une confession). La dernière note gagne.
  annotate(state, { ref, text }, env) {
    const target = liveEvents(state).find((e) => e.id === ref) || fail("Événement introuvable.");
    return push(state, rec(state, env, "note", { detail: String(text || "").trim().slice(0, 500), data: { re: target.id } }));
  },

  awardVif(state, { id }, env) {
    const p = needPlayer(state, id);
    if (vif(state).holder) fail("Le Vif d'or est déjà attribué. Annule l'attribution avant de le donner à quelqu'un d'autre.");
    return push(state, rec(state, env, "vif", { target: id, detail: `Vif d'or trouvé par ${p.name}` }));
  },

  useVif(state, { actor, bonus, mode }, env) {
    const me = needPlayer(state, actor), v = vif(state);
    if (v.holder !== actor) fail("Tu n'as pas le Vif d'or.");
    if (v.used) fail("Tu as déjà utilisé le Vif d'or.");
    if (!isActive(state, actor)) fail("Les fantômes n'ont plus de pouvoir.");
    if (!VIF_BONUSES.includes(bonus)) fail("Choisis un avantage.");
    if (!["secret", "public"].includes(mode)) fail("Choisis en secret ou en public.");
    let next = push(state, rec(state, env, "power", { actor, detail: `Vif d'or : ${bonus} (${mode === "public" ? "en public" : "en secret"})`, data: { power: "vif", bonus, mode, targets: [] } }));
    if (mode === "public") next = push(next, rec(next, env, "announce", { detail: `🏅 ${me.name} utilise le Vif d'or : ${bonus}.` }));
    return next;
  },

  // Le symbole de meute est impossible à faire : un loup le fait changer, une seule fois par partie. Il change pour tous les loups (et les faux symboles).
  // Jamais un objet caché : il faudrait le remettre à la main en pleine partie.
  changeSymbol(state, { actor }, env) {
    const p = needPlayer(state, actor);
    if (!isWolf(state, actor) || p.role === "Loup dormant" || !state.config.symbol) fail("Seuls les loups qui ont un symbole de meute peuvent le changer.");
    if (!isActive(state, actor)) fail("Les fantômes n'ont plus de pouvoir.");
    if (liveEvents(state).some((e) => e.kind === "symbol")) fail("Le symbole a déjà été changé : une seule fois par partie.");
    const symbol = suggestSymbol({ auto: true, not: state.config.symbol, rng: env.rng });
    let next = { ...state, config: { ...state.config, symbol } };
    next = push(next, rec(next, env, "symbol", { actor, detail: "Symbole de meute changé", before: state.config.symbol, after: symbol }));
    for (const w of rewardWolves(next)) next = tellTo(next, env, w.id, `Un loup a fait changer le symbole de meute. Nouveau symbole : ${symbol}`);
    return next;
  },

  setPin(state, { id, pin }) { return mapPlayer(state, id, { pin }); },
  resetPin(state, { id }) { return mapPlayer(state, id, { pin: null }); },

  // ----- quêtes de la partie sans MJ -----
  // La cloche propose les quêtes (auto.js). Le groupe choisit, note le résultat et le gagnant du bonus sur la salle.
  proposeQuest(state, { names = [] }, env) {
    const pool = state.config.quests || [];
    if (!names.length || names.some((name) => !pool.some((q) => q.name === name))) fail("Quête inconnue.");
    const n = liveEvents(state).filter((e) => e.kind === "quest" && e.data.step === "propose").length + 1;
    const next = push(state, rec(state, env, "quest", { detail: `Quête ${n} proposée : ${names.join(" ou ")}`, data: { step: "propose", n, options: names } }));
    return say(next, env, names.length > 1
      ? `🎯 Quête ${n} : choisissez ensemble sur l'ordinateur de la salle, ${names.join(" ou ")}.`
      : `🎯 Quête ${n} : ${names[0]}. Lancez-la sur l'ordinateur de la salle.`);
  },

  pickQuest(state, { name }, env) {
    const q = openQuest(state);
    if (q.picked) fail("La quête est déjà choisie.");
    const card = q.options.find((c) => c.name === name) || fail("Choisis une des quêtes proposées.");
    const teams = isDuel(card) ? splitTeams(state, env) : null;
    let next = push(state, rec(state, env, "quest", { detail: `Quête ${q.n} choisie : ${card.name}`, data: { step: "pick", n: q.n, name, ...(teams ? { teams } : {}) } }));
    next = say(next, env, `🎯 Quête ${q.n} : ${card.name} (${card.kind}, ${card.duration}). Tout le monde joue, fantômes compris. ${card.howNoGm}`);
    if (teams) next = say(next, env, `Équipe A : ${teamNames(state, teams[0])}. Équipe B : ${teamNames(state, teams[1])}. Un fantôme ne peut pas être champion.`);
    return next;
  },

  questResult(state, { success, team }, env) {
    const q = openQuest(state);
    if (!q.picked) fail("Choisissez d'abord la quête.");
    if (q.result) fail("Le résultat est déjà noté.");
    let next;
    if (q.duel) {
      if (![0, 1].includes(team)) fail("Choisis l'équipe gagnante.");
      next = push(state, rec(state, env, "quest", { detail: `Quête ${q.n} : l'équipe ${TEAM[team]} gagne`, data: { step: "result", n: q.n, team } }));
      next = say(next, env, `🏆 Quête ${q.n} : l'équipe ${TEAM[team]} gagne. Ses membres choisissent en secret qui reçoit un bonus, dans l'onglet Mon pouvoir.`);
      for (const id of q.teams[team]) next = tellTo(next, env, id, "Ton équipe a gagné la quête : choisis en secret qui reçoit le bonus, dans l'onglet Mon pouvoir.");
    } else {
      next = push(state, rec(state, env, "quest", { detail: `Quête ${q.n} ${success ? "réussie" : "échouée"}`, data: { step: "result", n: q.n, success: !!success } }));
      next = say(next, env, success
        ? `✅ Quête ${q.n} réussie : le village gagne un bonus. Votez à main levée, puis touchez le nom choisi sur la salle.`
        : `❌ Quête ${q.n} échouée : les loups choisissent un avantage en secret.`);
      if (!success) for (const p of rewardWolves(next)) next = tellTo(next, env, p.id, "La quête a échoué : choisis l'avantage des loups dans l'onglet Mon pouvoir. Le choix le plus nommé gagne.");
    }
    const after = currentQuest(next);
    return after.voters.length || !after.result || after.result.success ? next : settleQuest(next, env); // aucun loup actif : pas d'avantage
  },

  // Quête coopérative réussie : le nom désigné à main levée.
  questGive(state, { target }, env) {
    const q = openQuest(state);
    if (!q.result?.success || q.duel) fail("Pas de bonus du village à donner.");
    if (q.reward) fail("Le bonus est déjà donné.");
    const t = needPlayer(state, target);
    if (!isActive(state, target)) fail(`${t.name} est déjà éliminé(e).`);
    let next = push(state, rec(state, env, "quest", { target, detail: `Bonus de la quête ${q.n} pour ${t.name}`, data: { step: "reward", n: q.n, to: target } }));
    next = say(next, env, `🎁 ${t.name} reçoit le bonus du village. Choisis-le en secret dans l'onglet Mon pouvoir.`);
    return tellTo(next, env, target, "Le village t'a choisi(e) : choisis ton bonus dans l'onglet Mon pouvoir, avant la prochaine cloche.");
  },

  // Vote secret : un loup choisit l'avantage (et sa cible), un membre de l'équipe gagnante choisit qui reçoit le bonus.
  questVote(state, { actor, choice, target }, env) {
    const q = openQuest(state);
    if (q.reward || !q.voters.includes(actor)) fail("Ce choix ne te concerne pas.");
    if (q.duel) {
      if (!target || !isActive(state, target)) fail("Choisis un joueur actif.");
      choice = null;
    } else {
      if (!WOLF_ADVANTAGES.includes(choice)) fail("Choisis un avantage.");
      target = checkRewardTarget(state, actor, choice, target);
    }
    const label = q.duel ? `pour ${player(state, target).name}` : `${choice}${target ? " sur " + player(state, target).name : ""}`;
    const next = push(state, rec(state, env, "quest", { actor, target, detail: `Vote pour la quête ${q.n} : ${label}`, data: { step: "vote", n: q.n, choice, target: target || null } }));
    const after = currentQuest(next);
    return after.votes.length === after.voters.length ? settleQuest(next, env) : next;
  },

  // Le gagnant du bonus le choisit, en secret. Il s'applique à la résolution suivante.
  questBonus(state, { actor, bonus, target }, env) {
    const q = openQuest(state);
    if (q.reward?.to !== actor) fail("Tu n'as pas de bonus de quête.");
    if (q.bonus) fail("Tu as déjà choisi ton bonus.");
    if (!isActive(state, actor)) fail("Les fantômes n'ont plus de pouvoir.");
    if (!VIF_BONUSES.includes(bonus)) fail("Choisis un bonus.");
    target = checkRewardTarget(state, actor, bonus, target);
    const next = push(state, rec(state, env, "quest", { actor, target, detail: `Bonus de quête : ${bonus}${target ? " sur " + player(state, target).name : ""}`, data: { step: "bonus", n: q.n, bonus, target: target || null } }));
    return tellTo(next, env, actor, `Bonus choisi : ${bonus}. Il s'applique à la prochaine cloche.`);
  },

  // ----- MJ -----
  // Événement libre (même logique que l'ancien tableau MJ).
  record(state, { kind, actor, target, detail = "", weight = 1, cause = "normal", by }, env) {
    if (!["vote", "attack", "protection", "avoided", "loss", "heal", "power", "note"].includes(kind)) fail("Type d'événement inconnu.");
    if (!["note", "power"].includes(kind) && !target) fail("Choisis une cible pour cet événement.");
    let delta = 0, reason = detail.trim();
    if (kind === "vote") {
      if (actor && !isActive(state, actor)) fail("Un fantôme ne peut plus voter.");
      if (target && !isActive(state, target)) fail("La cible du vote est déjà éliminée.");
      if (!Number.isInteger(weight) || weight < 1 || weight > 100) fail("Indique de 1 à 100 bulletins entiers.");
    }
    if (kind === "avoided" && !reason) fail("Indique pourquoi la mort ou la perte de vie a été évitée.");
    if (kind === "loss") {
      if (!isActive(state, target)) fail("Ce joueur est déjà éliminé.");
      const lost = liveEvents(state).some((e) => e.target === target && e.phase === state.phase && e.kind === "loss");
      if (lost && !["hunter", "fire", "lovers"].includes(cause)) fail("Une seule vie perdue par manche. Seuls le tir du Chasseur, l'Embrasement et le lien des amoureux peuvent dépasser cette limite.");
      delta = -1;
      if (cause === "hunter") reason = "Tir du Chasseur" + (reason ? " : " + reason : "");
    }
    if (kind === "heal") {
      if (!isActive(state, target)) fail("Un soin ne ressuscite pas un fantôme.");
      if (lives(state, target) >= MAX_LIVES) fail(`Ce joueur a déjà ses ${MAX_LIVES} vies.`);
      delta = 1;
    }
    const data = kind === "loss" && cause !== "normal" ? { cause, ...(by ? { by } : {}) } : undefined;
    return push(state, rec(state, env, kind, { actor, target, detail: reason, delta, weight: kind === "vote" ? weight : 1, data }));
  },

  answer(state, { target, text, re }, env) {
    needPlayer(state, target);
    if (!String(text || "").trim()) fail("Écris la réponse.");
    return push(state, rec(state, env, "answer", { target, detail: text.trim(), data: { re: re || null } }));
  },

  announce(state, { text }, env) {
    if (!String(text || "").trim()) fail("Écris l'annonce.");
    return push(state, rec(state, env, "announce", { detail: text.trim().slice(0, 500) }));
  },

  grant(state, { actor, power }, env) {
    needPlayer(state, actor);
    return push(state, rec(state, env, "grant", { target: actor, detail: `Action en plus : ${power}`, data: { power } }));
  },

  void(state, { ref }, env) {
    const target = liveEvents(state).find((e) => e.id === ref) || fail("Événement introuvable ou déjà annulé.");
    let next = push(state, rec(state, env, "void", { ref, detail: `${target.kind} ${target.actorName}${target.targetName ? " → " + target.targetName : ""}` }));
    const t = player(next, target.target);
    const after = t && target.delta ? lives(next, t.id) : 0;
    if (after > MAX_LIVES || after < 0) fail(`Annuler cet événement donnerait à ${t.name} un nombre de vies impossible. Annule d'abord ses événements plus récents.`);
    if (target.kind === "role" && t?.role === target.after) next = mapPlayer(next, t.id, { role: target.before });
    if (target.kind === "camp" && t?.camp === target.after) next = mapPlayer(next, t.id, { camp: target.before });
    if (target.kind === "symbol" && next.config.symbol === target.after) next = { ...next, config: { ...next.config, symbol: target.before } };
    if (target.data?.power === "camp" && player(next, target.actor)?.camp === target.after) next = mapPlayer(next, target.actor, { camp: target.before });
    return next;
  },

  setRole(state, { id, role }, env) {
    const p = needPlayer(state, id);
    if (p.role === role) return state;
    return push(mapPlayer(state, id, { role }), rec(state, env, "role", { target: id, detail: `${p.role} → ${role}`, before: p.role, after: role }));
  },
  setCamp(state, { id, camp }, env) {
    const p = needPlayer(state, id);
    if (p.camp === camp) return state;
    const label = (c) => (c === "wolf" ? "Loups" : "Village");
    return push(mapPlayer(state, id, { camp }), rec(state, env, "camp", { target: id, detail: `${label(p.camp)} → ${label(camp)}`, before: p.camp, after: camp }));
  },
  setFlag(state, { id, flag, value }) {
    if (!["noVote", "charmed", "notes", "mission", "fakeSymbol"].includes(flag)) fail("Réglage inconnu.");
    return mapPlayer(state, id, { [flag]: value });
  },
  addPlayer(state, { name, role }, env) {
    const clean = String(name || "").trim();
    if (!clean || !role) fail("Indique un nom et un rôle.");
    if (state.players.length >= 20) fail("Maximum 20 joueurs.");
    if (state.players.some((p) => p.name.toLocaleLowerCase("fr") === clean.toLocaleLowerCase("fr"))) fail("Ce nom existe déjà.");
    return { ...state, players: [...state.players, { id: env.id(), name: clean, role, camp: defaultCamp(role), notes: "", mission: "", pin: null, noVote: false, charmed: false, fakeSymbol: false }] };
  },

  // Retire un joueur qui n'a encore rien fait (ajouté par erreur, invité qui ne vient pas).
  // Un joueur cité dans le journal ne peut pas disparaître sans casser l'historique : on l'élimine avec −1 vie.
  removePlayer(state, { id }) {
    const p = needPlayer(state, id);
    if (JSON.stringify([state.events, state.conclusion]).includes(id)) fail(`${p.name} apparaît déjà dans le journal. Pour le sortir du jeu, enlève-lui ses ${MAX_LIVES} vies.`);
    return { ...state, players: state.players.filter((q) => q.id !== id) };
  },

  control(state, { patch }) {
    const allowed = ["voteOpen", "actionsOpen", "confessionalOpen", "brouillard"];
    const safe = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
    return { ...state, control: { ...state.control, ...safe } };
  },
  // Cloche : ferme votes et actions, le MJ résout.
  ring(state, { bellId }, env) {
    const bell = state.config.bells.find((b) => b.id === bellId) || nextBell(state);
    const rung = bell && !state.rung.includes(bell.id) ? [...state.rung, bell.id] : state.rung;
    const next = { ...state, rung, control: { ...state.control, voteOpen: false, actionsOpen: false, resolving: true } };
    return push(next, rec(state, env, "bell", { detail: bell ? `Cloche : ${bell.label}` : "Cloche", data: { bell: bell?.id } }));
  },
  openManche(state, { phase }, env) {
    if (!PHASES[phase]) fail("Manche inconnue.");
    const next = { ...state, phase, control: { ...state.control, voteOpen: true, actionsOpen: true, resolving: false } };
    return push(next, rec(next, env, "bell", { detail: `Ouverture : ${PHASES[phase]}`, data: { open: phase } }));
  },
  pause(state, _cmd, env) { return state.control.pausedAt ? state : { ...state, control: { ...state.control, pausedAt: env.now() } }; },
  resume(state, _cmd, env) {
    if (!state.control.pausedAt) return state;
    const ms = new Date(env.now()) - new Date(state.control.pausedAt);
    return { ...state, control: { ...state.control, pausedAt: null }, config: { ...state.config, bells: shiftBells(state, ms) } };
  },
  shiftBells(state, { minutes }) { return { ...state, config: { ...state.config, bells: shiftBells(state, minutes * 60000) } }; },
  setConfig(state, { patch }) {
    const safe = Object.fromEntries(Object.entries(patch).filter(([k]) => ["ballots", "confessionLimit", "confessionSeconds", "symbol", "bells"].includes(k)));
    return { ...state, config: { ...state.config, ...safe } };
  },
  // Terminer pour de bon : ferme votes et actions, affiche le message de victoire. Rappeler la commande met le texte à jour.
  endGame(state, { message = "", info = "", reveal = false }, env) {
    if (!state.conclusion.winner) fail("Choisis d'abord le résultat de la partie.");
    const ending = { message: String(message).slice(0, 500), info: String(info).slice(0, 2000), reveal: !!reveal };
    if (state.ending) return { ...state, ending };
    const next = { ...state, ending, control: { ...state.control, voteOpen: false, actionsOpen: false, resolving: false } };
    return push(next, rec(next, env, "bell", { detail: "Fin de la partie", data: { end: true } }));
  },
  // Annule la fin. Votes et actions restent fermés : le MJ les rouvre lui-même.
  reopenGame(state, _cmd, env) {
    if (!state.ending) return state;
    const next = { ...state, ending: null };
    return push(next, rec(next, env, "bell", { detail: "Partie rouverte", data: { end: false } }));
  },
  conclude(state, { winner, notes, solos }) { return { ...state, conclusion: { winner, notes, solos: solos ?? state.conclusion.solos ?? [] } }; },
};

function shiftBells(state, ms) {
  return state.config.bells.map((b) => (state.rung.includes(b.id) ? b : { ...b, at: new Date(new Date(b.at).getTime() + ms).toISOString() }));
}

export const PLAYER_COMMANDS = ["vote", "action", "wolfPaper", "rumor", "confession", "setPin", "useVif", "questVote", "questBonus", "changeSymbol"];

export function apply(state, cmd, env = defaultEnv) {
  const fn = COMMANDS[cmd.type] || fail("Commande inconnue : " + cmd.type);
  return fn(state, cmd, env);
}

export { roleKey };
