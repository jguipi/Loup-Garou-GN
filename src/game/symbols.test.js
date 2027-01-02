import { test, expect } from "vitest";
import { SYMBOLS, suggestSymbol } from "./symbols.js";

test("la liste est propre : textes uniques, sans tiret cadratin, des trois sortes", () => {
  const texts = SYMBOLS.map((s) => s.text);
  expect(new Set(texts).size).toBe(texts.length);
  for (const text of texts) expect(text).not.toContain("\u2014"); // tiret cadratin, écrit échappé : le dépôt n'en contient aucun
  expect(new Set(SYMBOLS.map((s) => s.kind))).toEqual(new Set(["geste", "phrase", "objet"]));
});

test("une phrase de code donne aussi la réponse de l'autre loup, un geste dit quand le faire", () => {
  for (const s of SYMBOLS.filter((x) => x.kind === "phrase")) expect(s.text).toMatch(/dis à quelqu'un « .+ ». Un loup répond « .+ »\.$/);
  for (const s of SYMBOLS.filter((x) => x.kind === "geste")) expect(s.text).toContain("en terminant une phrase");
  expect(SYMBOLS.some((s) => /ventre/.test(s.text))).toBe(true);
  expect(SYMBOLS.some((s) => /bière, du vin ou de l'eau.+Avec plaisir/.test(s.text))).toBe(true);
});

test("sans MJ, jamais d'objet caché (personne ne peut le remettre)", () => {
  for (let i = 0; i < SYMBOLS.length; i++) expect(suggestSymbol({ auto: true, rng: () => i / SYMBOLS.length })).not.toMatch(/^Objet caché/);
  expect(SYMBOLS.filter((s) => s.kind === "objet").length).toBeGreaterThan(0);
});

test("chaque tirage vient de la liste, et le bouton ne répète pas le symbole courant", () => {
  const all = SYMBOLS.map((s) => s.text);
  for (let i = 0; i < 50; i++) expect(all).toContain(suggestSymbol());
  const current = all[0];
  for (let i = 0; i < all.length; i++) expect(suggestSymbol({ not: current, rng: () => i / all.length })).not.toBe(current);
  expect(suggestSymbol({ rng: () => 0 })).toBe(all[0]);
  expect(suggestSymbol({ rng: () => 0.999 })).toBe(all.at(-1));
});
