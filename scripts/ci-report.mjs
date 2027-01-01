// Rapport de tests et de couverture en markdown (stdout). Lit coverage/tests.json et coverage/coverage-summary.json.
// Les seuils viennent de vite.config.js (seul endroit où ils sont réglés).
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import config from "../vite.config.js";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const tests = read("coverage/tests.json");
const cov = read("coverage/coverage-summary.json");
const thresholds = config.test.coverage.thresholds;
const pct = (n) => n.toFixed(1).replace(".", ",") + " %";
const rel = (p) => relative(process.cwd(), p);

const rows = tests.testResults.map((f) => {
  const a = f.assertionResults;
  return { name: rel(f.name), total: a.length, failed: a.filter((t) => t.status === "failed").length };
}).sort((a, b) => a.name.localeCompare(b.name));
const failed = tests.testResults.flatMap((f) => f.assertionResults.filter((t) => t.status === "failed").map((t) => `${rel(f.name)} : ${t.fullName}`));

// Couverture par dossier : somme des lignes et branches des fichiers du dossier.
const files = Object.entries(cov).filter(([k]) => k !== "total").map(([k, v]) => [rel(k), v]);
const sum = (pre, key) => files.filter(([f]) => f.startsWith(pre)).reduce((s, [, v]) => ({ covered: s.covered + v[key].covered, total: s.total + v[key].total }), { covered: 0, total: 0 });
const share = (s) => (s.total ? (100 * s.covered) / s.total : 100);
const zones = ["src/game", "src/views", "src/confessional"].map((z) => {
  const th = thresholds[z + "/**"] || {};
  const lines = share(sum(z + "/", "lines")), branches = share(sum(z + "/", "branches"));
  const ok = lines >= (th.lines ?? 0) && branches >= (th.branches ?? 0);
  const seuil = [th.lines && `${th.lines} % lignes`, th.branches && `${th.branches} % branches`].filter(Boolean).join(", ") || "aucun";
  return `| \`${z}\` | ${pct(lines)} | ${pct(branches)} | ${seuil} | ${th.lines || th.branches ? (ok ? "OK" : "ÉCHEC") : "-"} |`;
});

const ok = tests.numFailedTests === 0;
console.log(`<!-- ci-report -->
## Rapport de tests et de couverture

**${ok ? "Tous verts" : "ÉCHEC"} : ${tests.numPassedTests} tests réussis sur ${tests.numTotalTests}${ok ? "" : `, ${tests.numFailedTests} en échec`}.** Le parcours e2e est dans la vérification \`e2e\`.
${failed.length ? "\n" + failed.map((f) => `- ${f}`).join("\n") + "\n" : ""}
### Tests

| Fichier | Tests | Échecs |
|---|---:|---:|
${rows.map((r) => `| \`${r.name}\` | ${r.total} | ${r.failed} |`).join("\n")}

### Couverture

| Zone | Lignes | Branches | Seuil | État |
|---|---:|---:|---|---|
${zones.join("\n")}
| Total | ${pct(cov.total.lines.pct)} | ${pct(cov.total.branches.pct)} | | |

Les seuils sont dans \`vite.config.js\`. \`npm test\` échoue en dessous.`);
