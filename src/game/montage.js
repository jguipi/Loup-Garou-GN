// Manifeste du paquet de confessions : tout ce qu'un outil de montage (ou une IA) doit savoir pour faire un montage drôle.
// Contient des secrets (rôles). À utiliser après la révélation des rôles.
import { PHASES, RESULTS } from "./rules.js";
import { liveEvents, lives, player, soloNames } from "./engine.js";
import { clock, minutesSince } from "./narrate.js";

const status = (state, id) => (lives(state, id) === 0 ? "éliminé" : lives(state, id) === 1 ? "blessé" : "en pleine santé");

export function montageManifest(state, clips) {
  const byId = new Map(clips.map((c) => [`${c.folderName}/${c.fileName}`, c]));
  const events = liveEvents(state);
  const notes = new Map();
  events.filter((e) => e.kind === "note" && e.data?.re).forEach((e) => notes.set(e.data.re, e.detail));
  const used = new Set();
  const confessions = events.filter((e) => e.kind === "confession").map((e, i) => {
    const m = e.data.meta || {}, p = player(state, e.actor), clip = byId.get(e.data.clipId);
    if (clip) used.add(e.data.clipId);
    return {
      order: i + 1, file: e.data.clipId, fileFound: !!clip,
      player: p?.name, consentToUse: m.consent !== false,
      roleAtRecording: m.role, roleFinal: p?.role, campAtRecording: m.camp, campFinal: p?.camp,
      livesAtRecording: m.lives, finalStatus: p && status(state, p.id),
      manche: PHASES[e.phase], context: e.data.context === "vote" ? "juste après un vote" : "libre",
      recordedAt: e.time, clock: clock(e.time), minutesSinceGameStart: minutesSince(e.time, state.config.started),
      durationSeconds: m.seconds ?? null, activePlayersThen: m.activePlayers,
      votedThisManche: m.votedFor || [], votesAgainstHimThisManche: m.votesAgainst ?? 0,
      justBefore: m.justBefore || [], gmNote: notes.get(e.id) || "",
    };
  });
  // Clips du confessionnal libre (sans lien avec la partie).
  const free = clips.filter((c) => !used.has(`${c.folderName}/${c.fileName}`))
    .map((c) => ({ file: `${c.folderName}/${c.fileName}`, player: c.name, context: "confessionnal libre", recordedAt: new Date(c.createdAt).toISOString(), consentToUse: c.meta?.consent !== false }));
  return {
    game: "Loup-Garou : la nuit des secrets", exportedAt: new Date().toISOString(),
    result: RESULTS[state.conclusion.winner] || "non renseigné", soloWinners: soloNames(state), finalNotes: state.conclusion.notes,
    gameStartedAt: state.config.started,
    players: state.players.map((p) => ({ name: p.name, initialRole: events.find((e) => e.kind === "role" && e.target === p.id)?.before || p.role, finalRole: p.role, finalCamp: p.camp, finalStatus: status(state, p.id), confessions: confessions.filter((c) => c.player === p.name).length })),
    confessions, freeClips: free,
  };
}

export function montageReadme(manifest) {
  return `# Paquet de montage : ${manifest.game}

Ce paquet contient les vidéos de confession de la soirée et \`manifest.json\`.

## Pour l'IA ou le monteur

Fais un montage court, drôle et rythmé (2 à 4 minutes) avec ces confessions.

1. **Respecte le consentement.** N'utilise jamais un clip où \`consentToUse\` vaut \`false\`.
2. **Le suspense d'abord, la révélation ensuite.** Suis l'ordre de la partie (\`order\`, \`manche\`). Ne dévoile le rôle réel (\`roleFinal\`, \`campFinal\`) qu'à la fin, ou en sous-titre au moment où la personne se trompe ou ment le plus.
3. **Cherche les contrastes.** Une personne qui accuse avec aplomb alors que son rôle dit le contraire (\`roleAtRecording\`, \`campAtRecording\`). Une confession \`juste après un vote\` avec \`votedThisManche\` et \`votesAgainstHimThisManche\`. Une confession juste après une perte de vie (\`justBefore\`, \`livesAtRecording\`).
4. **Utilise \`gmNote\`.** Le MJ y note ce qui est dit ou drôle dans le clip. Ces clips passent en premier.
5. **Sous-titres courts.** Nom, manche, et au besoin « ce qui vient de se passer » (\`justBefore\`). Termine sur le résultat : ${manifest.result}.
6. N'invente rien : pas de dialogue ni de fait absent des données. Si une donnée manque, ne la montre pas.

Les rôles sont secrets pendant la partie. Ce fichier est à utiliser après la révélation. Les clips ne quittent pas ton ordinateur sauf si tu les envoies toi-même.
`;
}
