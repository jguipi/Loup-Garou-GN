// Écrit dist/coverage.json au format « endpoint » de shields.io (badge de couverture du README).
// Lit coverage/coverage-summary.json (reporter json-summary). Appelé par pages.yml après le build.
import { readFileSync, writeFileSync } from "node:fs";

const pct = JSON.parse(readFileSync("coverage/coverage-summary.json", "utf8")).total.lines.pct;
const color = pct >= 90 ? "brightgreen" : pct >= 75 ? "green" : pct >= 60 ? "yellow" : "red";
writeFileSync("dist/coverage.json", JSON.stringify({ schemaVersion: 1, label: "couverture", message: `${pct.toFixed(1)} %`, color }));
