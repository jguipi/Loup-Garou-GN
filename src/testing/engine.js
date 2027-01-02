// Aides communes aux tests du moteur : horloge et ids déterministes, parties toutes prêtes.
import { apply, newState } from "../game/engine.js";

let n = 0;
export const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
export const run = (s, cmd, e = env) => apply(s, cmd, e);
// Le joueur qui a ce rôle (le premier), ou son id avec byRole.
export const who = (s, role) => s.players.find((p) => p.role === role);
export const byRole = (s, role) => who(s, role).id;
// Les tests des bulletins partent de 2 (le défaut du jeu est 1) : ils vérifient la limite, pas la valeur.
export const mkGame = (roles, { bells = [], code = "ABCD", gm = {}, auto = false, quests, ballots = 2, symbol = "", env: e = env } = {}) =>
  newState({ code, gm, bells, auto, quests, ballots, symbol, players: roles.map((role, i) => ({ name: "J" + i, role })) }, e);
export const toManche = (s, phase) => run(run(s, { type: "ring" }), { type: "openManche", phase });
