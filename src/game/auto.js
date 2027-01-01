// Partie sans MJ (bêta). À chaque cloche, l'app fait ce que le MJ ferait dans l'onglet Résolution,
// avec des choix par défaut. Même ordre que les règles : protections, blocages, attaques, pouvoirs,
// vote, effets en chaîne, informations. Un refus des règles (GameError) saute l'étape, comme un clic refusé.
import { MAX_LIVES, PHASES, defaultCamp } from "./rules.js";
import {
  GameError, announcements, apply, defaultEnv, inbox, isActive, liveEvents, lives, nextBell, player, resolveView,
  rumors, soloWins, suggestInvestigation, tally, winCheck,
} from "./engine.js";

// Rôles dont le pouvoir dépend d'un humain : sans MJ, ils n'ont aucun effet. Le Setup prévient.
export const NEEDS_GM = ["Lavandière", "Détective", "Empathe", "Montreur d'ours", "Gitane", "Maire", "Saint", "Loup dormant"];

export function autoDue(state, now = Date.now()) {
  const bell = nextBell(state);
  return !!(state.config.auto && bell && !state.conclusion.winner && !state.control.pausedAt && new Date(bell.at).getTime() <= now);
}

const pick = (list, env) => list[Math.floor(env.rng() * list.length)];
const names = (list) => list.map((p) => p.name).join(", ");

// Sonne la cloche, résout la manche, puis ouvre la suivante ou conclut la partie.
export function autoResolve(state, env = defaultEnv) {
  let s = apply(state, { type: "ring" }, env);
  const phase = s.phase;
  const before = new Map(s.players.map((p) => [p.id, lives(s, p.id)]));
  const ev = () => liveEvents(s).filter((e) => e.phase === phase);
  const go = (cmd) => { try { s = apply(s, cmd, env); return true; } catch (e) { if (e instanceof GameError) return false; throw e; } };
  const tell = (target, text, re) => go({ type: "answer", target, text, re });
  const loss = (target, extra = {}) => go({ type: "record", kind: "loss", target, ...extra });
  const avoided = (target, detail) => go({ type: "record", kind: "avoided", target, detail });
  // Un converti devient un Loup simple : il reçoit le symbole et ses cartes Attaque (3, pas 2, simplification de la bêta).
  const convert = (id) => {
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

  // 5. Vote du village : le plus voté perd 1 vie. Égalité : personne (le Maire n'est pas géré sans MJ).
  const [top, second] = tally(s, phase);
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

  // 7. Informations
  for (const { event, done } of resolveView(s, phase).infos) {
    if (done) continue;
    const t = event.data.targets;
    let text;
    switch (event.data.power) {
      case "voyante": {
        const { answer } = suggestInvestigation(s, event.actor, t[0], env);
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
  for (const c of liveEvents(s).filter((e) => e.data?.power === "cupidon")) {
    const [a, b] = c.data.targets;
    for (const [me, other] of [[a, b], [b, a]]) if (!inbox(s, me).some((e) => e.data?.re === `cupidon-${c.id}`)) tell(me, `Tu es amoureux(se) de ${player(s, other).name}. Si l'un de vous perd sa dernière vie, l'autre perd 1 vie.`, `cupidon-${c.id}`);
  }
  const dead = s.players.filter((p) => lives(s, p.id) === 0 && before.get(p.id) > 0);
  for (const g of s.players.filter((p) => p.role === "Fossoyeur" && isActive(s, p.id)))
    for (const d of dead) tell(g.id, `${d.name} vient d'être éliminé(e). Son rôle : ${d.role}.`, `fossoyeur-${phase}-${d.id}`);

  // Annonces publiques : le bilan (jamais un rôle), puis une rumeur lue au hasard.
  const hurt = s.players.filter((p) => lives(s, p.id) > 0 && lives(s, p.id) < before.get(p.id));
  const bilan = [
    dead.length ? `Éliminé(e)s : ${names(dead)}.` : "",
    hurt.length ? `Blessé(e)s : ${names(hurt)}.` : "",
    !dead.length && !hurt.length ? "Personne n'a perdu de vie." : "",
    tie ? "Égalité au vote : personne ne perd de vie." : "",
  ].filter(Boolean).join(" ");
  go({ type: "announce", text: `${PHASES[phase]} résolue. ${bilan}` });
  const told = new Set(announcements(s).map((e) => e.detail));
  const fresh = rumors(s).filter((r) => !told.has(RUMOR + r.detail));
  if (fresh.length) go({ type: "announce", text: RUMOR + pick(fresh, env).detail });

  const check = winCheck(s);
  if (!check.winner && phase !== "4") return apply(s, { type: "openManche", phase: String(Number(phase) + 1) }, env);
  return conclude(s, check, env);
}

const RUMOR = "📜 Rumeur : ";

// Fin de partie : victoire atteinte, sinon décompte du conseil final (fin de game.md, section 5).
function conclude(s, check, env) {
  let { winner, text } = check;
  if (!winner) {
    const wolves = s.players.filter((p) => p.camp === "wolf");
    if (wolves.length) {
      const lost = wolves.reduce((n, p) => n + MAX_LIVES - lives(s, p.id), 0);
      [winner, text] = lost * 2 > wolves.length * MAX_LIVES
        ? ["village", "Les loups ont perdu plus de la moitié de leurs vies : victoire du village."]
        : ["wolf", "Les loups ont gardé plus de la moitié de leurs vies : victoire des loups."];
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
