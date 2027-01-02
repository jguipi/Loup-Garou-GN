// Moteur de la partie. Fonctions pures : (état, commande) -> nouvel état, ou GameError.
// L'état est un journal d'événements. Vies, votes et quotas se recalculent, rien n'est stocké en double.
import { HOSTILE_ROLES, MAX_LIVES, PHASES, RESULTS, VIF_BONUSES, defaultCamp, powersOf, roleKey } from "./rules.js";
import { clock, minutesSince, narrate } from "./narrate.js";

export class GameError extends Error {}
const fail = (message) => { throw new GameError(message); };

export const defaultEnv = { now: () => new Date().toISOString(), id: () => crypto.randomUUID(), rng: Math.random };

// auto : partie sans MJ (bêta). L'app résout les manches à la cloche, voir auto.js.
export function newState({ code, gm, bells, ballots = 2, confessionLimit = 2, confessionSeconds = 15, symbol = "", auto = false, scenario = "", players }, env = defaultEnv) {
  return {
    version: 2,
    config: { code, gm, bells, ballots, confessionLimit, confessionSeconds, symbol, auto, scenario, started: env.now() },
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
  return power.quota.max + granted - mine.filter(scope).length;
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
      const alreadyHit = ev.some((e) => e.target === other && e.kind === "loss" && /amoureux/i.test(e.detail));
      if (lives(state, dead) === 0 && lives(state, other) > 0 && !alreadyHit)
        chain.push({ text: `${player(state, dead).name} est éliminé(e). Son amoureux(se) ${player(state, other).name} perd 1 vie.`, cmd: { type: "record", kind: "loss", target: other, detail: "Lien des amoureux" } });
    }
  }
  const model = liveEvents(state).find((e) => e.data?.power === "modele");
  if (model && lives(state, model.data.targets[0]) === 0) {
    const child = player(state, model.actor);
    if (child.camp !== "wolf") chain.push({ text: `Le modèle de ${child.name} est éliminé. L'Enfant sauvage devient loup.`, cmd: { type: "setCamp", id: child.id, camp: "wolf" } });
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

  setPin(state, { id, pin }) { return mapPlayer(state, id, { pin }); },
  resetPin(state, { id }) { return mapPlayer(state, id, { pin: null }); },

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
      if (lost && cause !== "hunter" && cause !== "fire") fail("Une seule vie perdue par manche. Seuls le tir du Chasseur et l'Embrasement peuvent dépasser cette limite.");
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

export const PLAYER_COMMANDS = ["vote", "action", "wolfPaper", "rumor", "confession", "setPin", "useVif"];

export function apply(state, cmd, env = defaultEnv) {
  const fn = COMMANDS[cmd.type] || fail("Commande inconnue : " + cmd.type);
  return fn(state, cmd, env);
}

export { roleKey };
