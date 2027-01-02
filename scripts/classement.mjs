// Fusionne des exports de classement (fichiers du bouton « Exporter le classement ») dans public/classement.json.
// Usage : npm run classement -- export1.json [export2.json ...]
// Les parties se reconnaissent à leur identifiant : relancer avec le même fichier ne change rien.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { exportFile, mergeRecords, parseExport } from "../src/game/leaderboard.js";

const TARGET = new URL("../public/classement.json", import.meta.url);
const files = process.argv.slice(2);
if (!files.length) { console.error("Usage : npm run classement -- export.json [autre.json ...]"); process.exit(1); }

let games = existsSync(TARGET) ? parseExport(readFileSync(TARGET, "utf8")) : [];
const before = games.length;
for (const file of files) {
  try { games = mergeRecords(games, parseExport(readFileSync(file, "utf8"))); }
  catch (e) { console.error(`${file} : ${e.message}`); process.exit(1); }
}
writeFileSync(TARGET, exportFile(games));
console.log(`public/classement.json : ${games.length} partie(s), ${games.length - before} nouvelle(s).`);
