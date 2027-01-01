// Garde-fous mécaniques des règles du dépôt (CLAUDE.md). Échoue si une règle est cassée.
import { test, expect } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const fichiers = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
const texte = fichiers.filter((f) => /\.(md|js|jsx|mjs|html|css|yml)$/.test(f) && f !== "package-lock.json");
const tests = fichiers.filter((f) => /\.(test|spec)\.jsx?$/.test(f) || f.startsWith("e2e/"));

const lignes = (f) => readFileSync(f, "utf8").split("\n").map((l, i) => [i + 1, l]);

test("aucun tiret cadratin dans le dépôt", () => {
  const trouves = texte.flatMap((f) => lignes(f).filter(([, l]) => l.includes("\u2014")).map(([n]) => `${f}:${n}`));
  expect(trouves).toEqual([]);
});

test("aucune attente fixe dans les tests (attendre une condition)", () => {
  const re = /waitForTimeout\(|setTimeout\(\s*\w+\s*,\s*\d+/;
  const trouves = tests
    .filter((f) => f !== "src/texte.test.js")
    .flatMap((f) => lignes(f).filter(([, l]) => re.test(l) && !l.includes("attente-negative")).map(([n]) => `${f}:${n}`));
  expect(trouves).toEqual([]);
});
