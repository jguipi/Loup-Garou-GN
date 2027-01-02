import { KINDS, ROLE_POWERS } from "./rules.js";

const powerLabel = (key) => Object.values(ROLE_POWERS).flat().find((p) => p.key === key)?.label || key;

// Une phrase française par événement. Sert au récap IA et aux métadonnées des confessions.
export function narrate(e) {
  const a = e.actorName, t = e.targetName;
  switch (e.kind) {
    case "vote": return `${a} vote contre ${t}${e.weight > 1 ? ` (${e.weight} bulletins)` : ""}`;
    case "attack": return `${a} attaque ${t}`;
    case "protection": return `${a} protège ${t}`;
    case "loss": return `${t} perd une vie${e.detail ? ` (${e.detail})` : ""}`;
    case "heal": return `${t} regagne une vie${e.detail ? ` (${e.detail})` : ""}`;
    case "avoided": return `La perte de vie de ${t} est évitée (${e.detail})`;
    case "power": return `${a} utilise un pouvoir : ${e.detail}${t ? ` sur ${t}` : ""}`;
    case "role": return `${t} change de rôle : ${e.detail}`;
    case "camp": return `${t} change de camp : ${e.detail}`;
    case "announce": return `Annonce publique : ${e.detail}`;
    case "rumor": return `Rumeur anonyme : « ${e.detail} »`;
    case "confession": return `${a} enregistre une confession (${e.data?.context === "vote" ? "après son vote" : "libre"})`;
    case "vif": return e.detail;
    case "bell": return e.detail;
    case "answer": return `Le MJ répond à ${t} : ${e.detail}`;
    case "grant": return `${t} reçoit une action en plus : ${powerLabel(e.data?.power)}`;
    case "void": return `Le MJ annule : ${e.detail}`;
    case "quest": return e.actor ? `${a}, en secret : ${e.detail}` : e.detail;
    case "symbol": return `${a} fait changer le symbole de meute : ${e.after}`;
    case "note": return `Note du MJ : ${e.detail}`;
    default: return `${KINDS[e.kind] || e.kind} : ${e.detail}`;
  }
}

export const clock = (iso) => new Date(iso).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const minutesSince = (iso, start) => Math.round((new Date(iso) - new Date(start)) / 60000);
