// Partie sans MJ (bêta). À chaque cloche, l'app fait ce que le MJ ferait dans l'onglet Résolution,
// avec des choix par défaut. Même ordre que les règles : protections, blocages, attaques, pouvoirs,
// vote, effets en chaîne, informations. Un refus des règles (GameError) saute l'étape, comme un clic refusé.
import { MAX_LIVES, PHASES, defaultCamp } from "./rules.js";
import {
  GameError, apply, currentQuest, defaultEnv, inbox, isActive, liveEvents, lives, nextBell, player, resolveView,
  rumors, settleQuest, soloWins, suggestInvestigation, tally, winCheck,
} from "./engine.js";

// Rôles dont le pouvoir dépend d'un humain : sans MJ, ils n'ont aucun effet. Le Setup prévient.
export const NEEDS_GM = ["Lavandière", "Détective", "Empathe", "Montreur d'ours", "Gitane", "Maire", "Saint", "Loup dormant"];

// Sans MJ, un scénario dont tous les loups dépendent d'un humain n'a pas de jeu (scénario 18 : deux Loups dormants qui ne se réveillent jamais).
export const needsGmToPlay = (roles) => {
  const wolves = roles.filter((r) => defaultCamp(r) === "wolf");
  return wolves.length > 0 && wolves.every((r) => NEEDS_GM.includes(r));
};

export function autoDue(state, now = Date.now()) {
  const bell = nextBell(state);
  return !!(state.config.auto && bell && !state.conclusion.winner && !state.control.pausedAt && new Date(bell.at).getTime() <= now);
}

const pick = (list, env) => list[Math.floor(env.rng() * list.length)];
const names = (list) => list.map((p) => p.name).join(", ");

// Sonne la cloche, résout la manche, puis ouvre la suivante ou conclut la partie.
export function autoResolve(state, env = defaultEnv) {
  const rung = nextBell(state);
  let s = settleQuest(apply(state, { type: "ring" }, env), env); // votes secrets de la quête : ceux reçus avant la cloche comptent
  const phase = s.phase;
  const before = new Map(s.players.map((p) => [p.id, lives(s, p.id)]));
  const ev = () => liveEvents(s).filter((e) => e.phase === phase);
  const go = (cmd) => { try { s = apply(s, cmd, env); return true; } catch (e) { if (e instanceof GameError) return false; throw e; } };
  const tell = (target, text, re) => go({ type: "answer", target, text, re });
  // Récompense de la quête précédente : bonus d'un joueur, ou avantage des loups (game.md section 8).
  const quest = currentQuest(s);
  const reward = quest?.applies === phase ? quest.reward : null;
  const bonus = reward?.to && quest.bonus ? { ...quest.bonus, to: reward.to } : null;
  const advantage = reward?.advantage ? reward : null;
  const immune = bonus?.bonus === "Immunité" && isActive(s, bonus.to) ? bonus.to : null;
  const loss = (target, extra = {}) => (target === immune ? avoided(target, "Immunité (bonus de quête)" + (extra.detail ? " : " + extra.detail : "")) : go({ type: "record", kind: "loss", target, ...extra }));
  const avoided = (target, detail) => go({ type: "record", kind: "avoided", target, detail });
  // Un converti devient un Loup simple : il reçoit le symbole et ses cartes Attaque (3, pas 2, simplification de la bêta).
  const convert = (id) => {
    if (!isActive(s, id) || player(s, id).camp === "wolf") return; // un éliminé ou un loup n'est pas converti
    go({ type: "setCamp", id, camp: "wolf" });
    if (defaultCamp(player(s, id).role) !== "wolf") go({ type: "setRole", id, role: "Loup simple" });
    tell(id, "Tu as été converti(e) : tu es maintenant un loup. Ta carte a changé.", `convert-${id}`);
  };

  // Deadline de la meute : meute complète = 1 carte Attaque en plus pour un loup tiré au sort.
  if (phase === "1") {
    const wolves = s.players.filter((p) => p.camp === "wolf" && p.role !== "Loup dormant");
    const papers = new Map(ev().filter((e) => e.data?.power === "meute").map((e) => [e.actor, e.data.found]));
    const complete = wolves.length > 1 && wolves.every((w) => {
      const found = papers.get(w.id) || [];
      const others = wolves.filter((o) => o !== w);
      return found.length === others.length && others.every((o) => found.includes(o.id));
    });
    if (complete) {
      const lucky = pick(wolves, env);
      go({ type: "grant", actor: lucky.id, power: "attaque" });
      tell(lucky.id, "Meute complète : tu as une carte Attaque en plus.", "pack-bonus");
    }
  }

  const view = resolveView(s, phase);
  const blocked = new Set(view.blocks.flatMap((e) => e.data.targets));
  if (advantage?.advantage === "Silence" && advantage.target) blocked.add(advantage.target);
  const free = (e) => !blocked.has(e.actor);
  const protectedIds = new Set(ev().filter((e) => e.kind === "protection" && free(e)).map((e) => e.target));
  const soldatUsed = (id) => liveEvents(s).some((e) => e.kind === "avoided" && e.target === id && /Soldat/.test(e.detail));

  // 3. Attaques (la protection du Salvateur et le Soldat les annulent)
  for (const e of view.attacks.filter(free)) {
    if (!isActive(s, e.target)) continue;
    if (protectedIds.has(e.target)) avoided(e.target, "Protégé par le Salvateur");
    else if (player(s, e.target).role === "Soldat" && !soldatUsed(e.target)) avoided(e.target, "Soldat : première attaque ignorée");
    else loss(e.target, { cause: "attack", by: e.actor, detail: "Attaque des loups" });
  }

  // 4. Pouvoirs d'action, dans l'ordre où ils ont été joués
  for (const e of view.actions.filter(free)) {
    const t = e.data.targets[0];
    switch (e.data.power) {
      case "soin": go({ type: "record", kind: "heal", target: t, detail: "Potion de soin" }); break;
      case "poison": loss(t, { detail: "Poison de la Sorcière" }); break;
      case "tir": loss(t, { cause: "hunter" }); break;
      case "corbeau": go({ type: "record", kind: "vote", target: t, weight: 2, detail: "Corbeau : 2 bulletins" }); break;
      case "charme": e.data.targets.filter((id) => isActive(s, id)).forEach((id) => go({ type: "setFlag", id, flag: "charmed", value: true })); break;
      case "infect": convert(t); break;
      default: break;
    }
  }
  if (bonus?.bonus === "Soin") go({ type: "record", kind: "heal", target: bonus.to, detail: "Soin (bonus de quête)" });

  // 5. Vote du village : le plus voté perd 1 vie. Égalité : personne (le Maire n'est pas géré sans MJ). Veto des loups : rien.
  if (bonus?.bonus === "Double voix" && isActive(s, bonus.to))
    for (const e of ev().filter((v) => v.kind === "vote" && v.actor === bonus.to)) go({ type: "record", kind: "vote", target: e.target, detail: "Double voix (bonus de quête)" });
  const veto = advantage?.advantage === "Veto";
  const [top, second] = veto ? [] : tally(s, phase);
  const tie = !!top && !!second && second[1] === top[1];
  if (top && !tie) {
    if (player(s, top[0]).role === "Idiot") go({ type: "setFlag", id: top[0], flag: "noVote", value: true });
    else loss(top[0], { cause: "vote" });
  }

  // 6. Effets en chaîne : amoureux, Enfant sauvage, Embrasement. Une étape refusée n'est pas retentée.
  const seen = new Set();
  for (let round = 0; round < 10; round++) {
    const todo = resolveView(s, phase).chain.filter((c) => c.cmd && !seen.has(c.text));
    if (!todo.length) break;
    for (const { text, cmd } of todo) {
      seen.add(text);
      if (cmd.type === "setCamp") convert(cmd.id);
      else if (cmd.cause === "fire" && protectedIds.has(cmd.target)) avoided(cmd.target, "Protégé par le Salvateur");
      else if (cmd.kind === "loss") loss(cmd.target, cmd);
      else go(cmd);
    }
  }
  if (phase !== "4") {
    for (const h of s.players.filter((p) => p.role === "Chasseur" && lives(s, p.id) === 0)) {
      const shot = liveEvents(s).some((e) => e.data?.power === "tir" && e.actor === h.id);
      const told = inbox(s, h.id).some((e) => e.data?.re === `hunter-${h.id}`);
      if (!shot && !told) tell(h.id, "Tu es éliminé(e). Tire sur un joueur dans l'onglet Mon pouvoir avant la prochaine cloche.", `hunter-${h.id}`);
    }
  }

  // 7. Informations. Le Brouillard des loups ne sert qu'une fois.
  const investigate = (asker, target) => {
    const { answer, why } = suggestInvestigation(s, asker, target, env);
    if (why.some((w) => w.startsWith("Brouillard"))) go({ type: "control", patch: { brouillard: s.control.brouillard - 1 } });
    return answer;
  };
  for (const { event, done } of resolveView(s, phase).infos) {
    if (done) continue;
    const t = event.data.targets;
    let text;
    switch (event.data.power) {
      case "voyante": {
        const answer = investigate(event.actor, t[0]);
        const wolfOrNot = player(s, t[0]).role === "Espion" ? (env.rng() < 0.5 ? "LOUP" : "PAS LOUP") : answer; // l'Espion paraît parfois LOUP
        text = `Enquête sur ${player(s, t[0]).name} : ${wolfOrNot}`;
        break;
      }
      case "renard": text = `${names(t.map((id) => player(s, id)))} : ${t.some((id) => player(s, id).camp === "wolf") ? "au moins un loup" : "aucun loup"}`; break;
      case "espion": text = t.map((id) => `${player(s, id).name} : ${player(s, id).role}`).join(" ; "); break;
      case "espionnage": text = "Cibles des attaques : " + (liveEvents(s).filter((e) => e.kind === "attack" && e.phase === event.phase).map((e) => e.targetName).join(", ") || "aucune"); break;
      default: text = "Il n'y a pas de MJ pour répondre à ta question."; // Gitane
    }
    tell(event.actor, blocked.has(event.actor) ? "Ton pouvoir a été bloqué cette manche : pas de réponse." : text, event.id);
  }
  if (bonus?.target && isActive(s, bonus.to)) {
    const t = player(s, bonus.target);
    if (bonus.bonus === "Œil du village") tell(bonus.to, `Œil du village : ${t.name} est ${investigate(null, t.id)}.`, `oeil-${quest.n}`);
    if (bonus.bonus === "Voile levé") tell(bonus.to, `Voile levé : ${t.name} était ${t.role}.`, `voile-${quest.n}`);
  }
  const dead = s.players.filter((p) => lives(s, p.id) === 0 && before.get(p.id) > 0);
  for (const g of s.players.filter((p) => p.role === "Fossoyeur" && isActive(s, p.id)))
    for (const d of dead) tell(g.id, `${d.name} vient d'être éliminé(e). Son rôle : ${d.role}.`, `fossoyeur-${phase}-${d.id}`);

  // Annonces publiques : le bilan (jamais un rôle), puis une rumeur de cette manche tirée au sort.
  // Ensuite la boîte est vidée : toutes les rumeurs sont effacées (void), la manche suivante repart à zéro (game.md section 13).
  // Le texte lu reste dans son annonce publique.
  const hurt = s.players.filter((p) => lives(s, p.id) > 0 && lives(s, p.id) < before.get(p.id));
  const bilan = [
    dead.length ? `Éliminé(e)s : ${names(dead)}.` : "",
    hurt.length ? `Blessé(e)s : ${names(hurt)}.` : "",
    !dead.length && !hurt.length ? "Personne n'a perdu de vie." : "",
    tie ? "Égalité au vote : personne ne perd de vie." : "",
    veto ? "Veto des loups : le vote du village ne compte pas." : "",
  ].filter(Boolean).join(" ");
  go({ type: "announce", text: `${PHASES[phase]} résolue. ${bilan}` });
  const fresh = rumors(s).filter((r) => r.phase === phase);
  if (fresh.length) go({ type: "announce", text: RUMOR + pick(fresh, env).detail });
  for (const r of rumors(s)) go({ type: "void", ref: r.id });

  const check = winCheck(s);
  if (!check.winner && phase !== "4") {
    return openNext(proposeQuest(s, phase, env), phase, rung, env);
  }
  return conclude(s, check, env);
}

// Ouvre la manche suivante. Cloche sonnée en retard (ordinateur endormi, onglet fermé) : les suivantes glissent du même retard,
// sinon les manches restantes se résoudraient à la seconde, sans que personne puisse jouer.
const LATE_MS = 60000;
function openNext(s, phase, rung, env) {
  const late = rung ? new Date(env.now()) - new Date(rung.at) : 0;
  if (late > LATE_MS) s = apply(s, { type: "shiftBells", minutes: late / 60000 }, env);
  return apply(s, { type: "openManche", phase: String(Number(phase) + 1) }, env);
}

// Secours quand la résolution plante : la cloche sonne, la manche passe sans effet, la partie continue.
export function autoSkip(state, env = defaultEnv) {
  const phase = state.phase, rung = nextBell(state);
  const s = apply(apply(state, { type: "ring" }, env), { type: "announce", text: `${PHASES[phase]} : la résolution a échoué, la manche passe sans effet.` }, env);
  const check = winCheck(s);
  return phase === "4" || check.winner ? conclude(s, check, env) : openNext(s, phase, rung, env);
}

const RUMOR = "📜 Rumeur : ";

// Quête de la manche (game.md section 8) : après les manches 1 à 3, ou seulement après la manche 2 à moins de 7 joueurs.
// Deux propositions, le groupe choisit sur la salle : d'abord les quêtes du scénario pas encore jouées, puis les autres.
function proposeQuest(s, phase, env) {
  const pool = s.config.quests || [];
  if (!pool.length || (s.players.length < 7 ? phase !== "2" : !["1", "2", "3"].includes(phase))) return s;
  const played = liveEvents(s).filter((e) => e.kind === "quest" && e.data.step === "pick").map((e) => e.data.name);
  const rank = (q) => (played.includes(q.name) ? 2 : 0) + (q.scenario === false ? 1 : 0);
  const mixed = pool.map((q) => [env.rng(), q]).sort((a, b) => a[0] - b[0]).map(([, q]) => q);
  const names = mixed.sort((a, b) => rank(a) - rank(b)).slice(0, 2).map((q) => q.name);
  return apply(s, { type: "proposeQuest", names }, env);
}

// Fin de partie : victoire atteinte, sinon décompte du conseil final (fin de game.md, section 5).
function conclude(s, check, env) {
  let { winner, text } = check;
  if (!winner) {
    const wolves = s.players.filter((p) => p.camp === "wolf");
    if (wolves.length) {
      const lost = wolves.reduce((n, p) => n + MAX_LIVES - lives(s, p.id), 0);
      [winner, text] = lost * 2 > wolves.length * MAX_LIVES
        ? ["village", "Les loups ont perdu plus de la moitié de leurs vies : victoire du village."]
        : ["wolf", "Les loups n'ont pas perdu plus de la moitié de leurs vies : victoire des loups."];
    } else {
      const active = s.players.filter((p) => isActive(s, p.id)).length;
      [winner, text] = active * 2 > s.players.length
        ? ["village", "Plus de la moitié des joueurs sont encore actifs : victoire du village."]
        : ["unknown", "Moins de la moitié des joueurs sont encore actifs : aucun camp ne gagne."];
    }
  }
  const solos = soloWins(s).filter((w) => !w.needsActive || isActive(s, w.id)).map((w) => w.id);
  s = apply(s, { type: "conclude", winner, notes: text, solos }, env);
  return apply(s, { type: "announce", text: `🏁 Fin de la partie. ${text}` }, env);
}
