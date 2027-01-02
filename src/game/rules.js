// Données de règles lues par le code. Le texte vient de game.md, ici on garde ce que le code doit savoir.

export const MAX_LIVES = 2;
export const PHASES = { 1: "Manche 1", 2: "Manche 2", 3: "Manche 3", 4: "Conseil final" };
export const KINDS = {
  vote: "Vote", attack: "Attaque", protection: "Protection", avoided: "Mort / perte de vie évitée",
  loss: "Perte de vie", heal: "Soin", power: "Pouvoir / information", note: "Note",
  role: "Rôle modifié", camp: "Camp modifié", rumor: "Rumeur", confession: "Confession",
  answer: "Réponse du MJ", vif: "Vif d'or", announce: "Annonce", bell: "Cloche", grant: "Action accordée", void: "Annulation", quest: "Quête", symbol: "Symbole de meute",
};
export const RESULTS = {
  village: "Victoire du village", wolf: "Victoire des loups", white: "Victoire du Loup blanc seul",
  flute: "Victoire du Joueur de flûte", unknown: "Résultat non renseigné / partie interrompue",
};

// Le Vif d'or : un objet caché, trouvé par un joueur. Avantage à usage unique, au choix parmi les bonus du village.
export const VIF_BONUSES = ["Immunité", "Soin", "Œil du village", "Double voix", "Voile levé"];
// Avantages des loups après une quête coopérative échouée (game.md section 8). Partie sans MJ seulement.
export const WOLF_ADVANTAGES = ["Carte Attaque en plus", "Brouillard", "Mouchard", "Veto", "Silence"];
// Bonus ou avantage qui vise un joueur : actif, ou éliminé pour le Voile levé.
export const REWARD_TARGET = { "Œil du village": "active", "Voile levé": "ghost", Mouchard: "any", Silence: "active" };
export const isDuel = (quest) => /duel/i.test(quest?.kind || "");
// Ce qu'un fantôme peut et ne peut plus faire, montré sur son écran (game.md section 5, « Les joueurs éliminés deviennent des fantômes », et section 8 pour le Vif d'or).
export const GHOST = {
  can: [
    "Rester à la soirée et parler avec tout le monde.",
    "Enregistrer des confessions (onglet Confession).",
    "Écrire des rumeurs, sans information secrète.",
    "Jouer les quêtes, sans être champion.",
    "Observer et chercher les loups.",
  ],
  // Seulement avec un MJ : c'est lui qui donne les missions. Sans MJ, pas de mission individuelle.
  withGm: ["Accomplir une mission de fantôme, si le MJ t'en donne une."],
  cannot: [
    "Voter.",
    "Utiliser ton pouvoir de rôle.",
    "Utiliser le Vif d'or ou un bonus de quête.",
    "Révéler ton rôle ou une information secrète aux joueurs actifs.",
  ],
};

export const WOLF_RE = /^(Loup |Infect Père des Loups)/;
export const defaultCamp = (role) => (WOLF_RE.test(role) ? "wolf" : "village");
export const wolfCount = (n) => (n <= 10 ? 2 : n <= 15 ? 3 : 4);

// Écarts par défaut entre les interventions, en minutes (fiche-mj.md). Moins de 7 joueurs : une seule quête, à l'intervention 3.
const DEFAULT_GAPS = { normal: [15, 20, 20, 20], small: [15, 15, 15, 15] };
// Les 5 heures « HH:MM » des interventions : la première part de l'heure donnée (par défaut maintenant), les autres suivent avec les écarts par défaut.
export function defaultTimes(count, start = new Date()) {
  let minutes = typeof start === "string" ? start.split(":").reduce((h, m) => h * 60 + Number(m), 0) : start.getHours() * 60 + start.getMinutes();
  return [0, ...DEFAULT_GAPS[count >= 7 ? "normal" : "small"]].map((gap) => {
    minutes = (minutes + gap) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  });
}

// Heures « HH:MM » du jour en dates ISO. Une heure plus petite que la précédente tombe après minuit : le lendemain.
// startNow (partie sans MJ) : lancée après l'heure du début, tout glisse pour que le jeu commence maintenant.
export function bellTimes(times, startNow = false, now = new Date()) {
  let prev = 0;
  const at = times.map((t) => {
    const [h, m] = t.split(":").map(Number);
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    while (d.getTime() < prev) d.setDate(d.getDate() + 1);
    return (prev = d.getTime());
  });
  const late = startNow ? Math.max(0, now.getTime() - at[0]) : 0;
  return at.map((ms) => new Date(ms + late).toISOString());
}

// Pouvoirs joués par le joueur. targets = nombre de cibles (n ou [min, max]).
// quota.per : manche | game | pair (1 fois par paire de manches). info : le MJ doit répondre.
const P = (key, label, targets, quota, extra = {}) => ({ key, label, targets, quota, ...extra });
const M = (max) => ({ per: "manche", max });
const G = (max) => ({ per: "game", max });
const VOYANTE = P("voyante", "Sonder un joueur", 1, M(1), { info: true });

export const ROLE_POWERS = {
  Voyante: [VOYANTE],
  Ivrogne: [VOYANTE], // il croit être Voyante
  Renard: [P("renard", "Nommer 3 joueurs", 3, G(2), { info: true })],
  Gitane: [P("gitane", "Poser une question oui/non", 0, M(1), { info: true, text: true, ghostOnly: true })],
  Salvateur: [P("salvateur", "Protéger un joueur", 1, M(1), { kind: "protection" })],
  Sorcière: [P("soin", "Potion de soin", 1, G(1)), P("poison", "Potion de poison", 1, G(1))],
  Chasseur: [P("tir", "Tir du Chasseur", 1, G(1), { ghostOnly: true })],
  Corbeau: [P("corbeau", "Désigner un joueur (+2 bulletins)", 1, M(1))],
  Cupidon: [P("cupidon", "Désigner les amoureux", 2, G(1))],
  "Petite fille": [P("espionnage", "Regarder les cartes Attaque", 0, G(1), { info: true })],
  Espion: [P("espion", "Lire 3 rôles", 3, G(1), { info: true })],
  "Trouble-fête": [P("trouble", "Inverser les enquêtes sur 2 joueurs", 2, G(1))],
  "Enfant sauvage": [P("modele", "Choisir un modèle", 1, G(1))],
  "Chien-loup": [P("camp", "Choisir son camp", 0, G(1), { choices: [["village", "Village"], ["wolf", "Loups"]] })],
  "Joueur de flûte": [P("charme", "Charmer (jusqu'à 2 joueurs)", [1, 2], M(1))],
  Pyromane: [P("marque", "Marquer 2 joueurs", 2, M(1)), P("embrasement", "Embrasement (les marqués perdent 1 vie)", 0, G(1))],
  "Tueur masqué": [P("attaque", "Carte Attaque", 1, G(4), { kind: "attack" })],
  Prophète: [P("prophetie", "Prédire qui perdra une vie par le vote", 1, M(1))],
  "Loup dormant": [VOYANTE], // il se croit Voyante jusqu'à son réveil (le MJ le passe en Loup simple)
  "Loup simple": [P("attaque", "Carte Attaque", 1, G(3), { kind: "attack", wolf: true })],
  "Loup blanc": [
    P("attaque", "Carte Attaque", 1, G(3), { kind: "attack", wolf: true }),
    P("attaque-loup", "Viser un autre loup (toutes les 2 manches)", 1, { per: "pair", max: 1 }, { kind: "attack", wolf: true }),
  ],
  "Infect Père des Loups": [
    P("attaque", "Carte Attaque", 1, G(3), { kind: "attack", wolf: true }),
    P("infect", "Convertir une cible (1 fois)", 1, G(1), { wolf: true }),
  ],
  "Loup empoisonneur": [
    P("attaque", "Carte Attaque", 1, G(3), { kind: "attack", wolf: true }),
    P("bloque", "Bloquer un pouvoir (une manche)", 1, M(1), { wolf: true }),
  ],
};
// Rôles sans action : Lavandière, Détective, Empathe, Fossoyeur, Montreur d'ours, Soldat, Maire, Idiot, Maçons, Reclus, Saint, Bouffon.

// Rôles solitaires : leur victoire s'ajoute à celle d'un camp. Les deux premiers (hors Bouffon, Prophète) menacent tout le monde.
export const SOLO_ROLES = ["Joueur de flûte", "Bouffon", "Pyromane", "Tueur masqué", "Prophète"];
export const HOSTILE_ROLES = ["Tueur masqué", "Pyromane"];

// Le catalogue de game.md dit « Maçons » (pluriel). Chaque joueur reçoit « Maçon ».
export const roleKey = (role) => (role === "Maçon" ? "Maçons" : role);
export const powersOf = (role) => ROLE_POWERS[roleKey(role)] || [];
// Ce que le joueur voit sur sa carte (l'Ivrogne croit être Voyante).
export const shownRole = (role) => (role === "Ivrogne" || role === "Loup dormant" ? "Voyante" : role);

export function parseRoles(gameMd) {
  const section = gameMd.split("## 3. Les rôles")[1]?.split("\n## 4.")[0] || "";
  const roles = {};
  let group = "";
  for (const line of section.split("\n")) {
    const heading = line.match(/^### (.+)/);
    if (heading) group = heading[1];
    const role = line.match(/^\*\*([^*\n]+)\.\*\*\s*(.*)/);
    if (role) roles[role[1]] = { name: role[1], text: role[2].replace(/\*+/g, ""), group };
  }
  return roles;
}

// Les scénarios de scenarios.md en listes de rôles prêtes à charger. Un scénario « 14 à 15 joueurs » donne deux entrées.
const expandRoles = (text) => text.replace(/\.$/, "").split(", ").flatMap((item) => {
  const [, count = "1", name] = item.match(/^(?:(\d+) )?(.+)$/);
  const role = name.startsWith("Loups ") ? "Loup " + name.slice(6).replace(/s$/, "") : name;
  return Array(Number(count)).fill(role);
});

// Les quêtes de manche de scenarios.md (« ### N. Nom (type) »), sans le Vif d'or. howNoGm : la ligne « Sans MJ ».
export function parseQuests(md) {
  const section = md.split(/^## Les quêtes/m)[1]?.split(/^## /m)[0] || "";
  return section.split(/^### \d+\. /m).slice(1).map((part) => {
    const [, name, kind] = part.match(/^(.+?) \((.+?)\)/) || [];
    const field = (label) => part.match(new RegExp(`^- \\*\\*${label} :\\*\\* (.+)$`, "m"))?.[1].trim() || "";
    return { name, kind, duration: field("Durée").replace(/\.$/, ""), howNoGm: field("Sans MJ") };
  }).filter((q) => q.name && q.howNoGm);
}
const questKey = (name) => name.toLocaleLowerCase("fr").replace(/\s*\(.*\)$/, "").trim();

// Chaque entrée : une partie jouable (roles, groups par camp) et ce qu'il faut pour la choisir (nom, ambiance, twist, quêtes).
// questCards : les quêtes du scénario avec leur déroulement sans MJ.
export function parseScenarios(md) {
  const pool = new Map(parseQuests(md).map((q) => [questKey(q.name), q]));
  const plain = (text) => text.replace(/[*`]/g, ""); // le texte vient du markdown des règles
  const ambiance = Object.fromEntries([...md.matchAll(/^\| (\d+) \| [^|]+\| [^|]+\| ([^|]+) \|$/gm)].map((m) => [m[1], plain(m[2].trim())]));
  const list = [];
  for (const part of md.split(/^## Scénario /m).slice(1)) {
    const head = part.match(/^(\d+) : (.+?) \(/);
    if (!head) continue;
    const groups = [...part.matchAll(/^\*\*(Loups|Village|Rôles? solitaires?) \(\d+\) :\*\* (.+)$/gm)]
      .map((m) => ({ kind: m[1] === "Loups" ? "wolf" : m[1] === "Village" ? "village" : "solo", roles: expandRoles(m[2]) }));
    const extra = part.match(/^\*\*Pour \d+ joueurs :\*\* ajouter (?:le |la |l'|les )?([^.\n]+)\./m);
    const twist = part.match(/^\*\*Twist(?:, (.+?))? :\*\* (.+)$/m);
    const info = {
      num: head[1], name: head[2], ambiance: ambiance[head[1]] || "",
      who: plain(part.match(/^\*\*Pour qui :\*\* (.+)$/m)?.[1] || ""),
      twist: twist ? { title: plain(twist[1] || ""), text: plain(twist[2]) } : null,
      quests: part.match(/^\*\*Quêtes? :\*\* (.+?)\.?$/m)?.[1].split(", ") || [],
    };
    info.questCards = info.quests.map((q) => pool.get(questKey(q))).filter(Boolean);
    for (const g of extra ? [groups, groups.map((x) => (x.kind === "village" ? { ...x, roles: [...x.roles, extra[1]] } : x))] : [groups]) {
      const roles = g.flatMap((x) => x.roles);
      list.push({ label: `${head[1]}. ${head[2]} (${roles.length} joueurs)`, roles, groups: g, ...info });
    }
  }
  return list;
}
