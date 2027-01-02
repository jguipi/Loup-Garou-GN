// @vitest-environment jsdom
// Petits outils des vues : horloge, message d'erreur des règles, bip.
import { test, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { formatClock, useAction, Msg, beep, Timeline } from "./shared.jsx";
import { mkGame, run } from "../testing/engine.js";
import { timeline } from "../game/engine.js";

test("formatClock affiche minutes:secondes, puis heures, sans jamais descendre sous zéro", () => {
  expect(formatClock(0)).toBe("0:00");
  expect(formatClock(65_000)).toBe("1:05");
  expect(formatClock(3_725_000)).toBe("1:02:05");
  expect(formatClock(-5000)).toBe("0:00");
});

test("useAction garde le message d'erreur de la règle refusée, et le texte de succès sinon", async () => {
  let run;
  const Probe = ({ store }) => { const [r, message] = useAction(store); run = r; return <Msg message={message} />; };
  const store = { dispatch: vi.fn().mockRejectedValueOnce(new Error("Pas maintenant.")).mockResolvedValueOnce() };
  render(<Probe store={store} />);
  let ok;
  await act(async () => { ok = await run({ type: "x" }); });
  expect(ok).toBe(false);
  expect(screen.getByRole("alert").textContent).toBe("Pas maintenant.");
  await act(async () => { ok = await run({ type: "x" }, "Fait."); });
  expect(ok).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Fait.");
});

test("beep ne plante pas sans AudioContext, et joue trois notes sinon", () => {
  expect(() => beep()).not.toThrow();
  const start = vi.fn();
  vi.stubGlobal("AudioContext", class { currentTime = 0; destination = {}; createOscillator() { return { frequency: {}, connect: (g) => g, start, stop() {} }; } createGain() { return { gain: {}, connect() {} }; } });
  beep();
  expect(start).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
});

test("Timeline marque l'intervention en cours, les passées, et la résolution", () => {
  const bells = [1, 2, 3].map((i) => ({ id: "b" + i, label: `Intervention ${i} : étape ${i}`, at: `2026-12-31T2${i}:00:00.000Z` }));
  let s = { ...mkGame(["Voyante", "Sorcière"], { bells }), rung: ["b1"] };
  const { rerender } = render(<Timeline tl={timeline(s)} />);
  expect(screen.getByText(/On est ici : Manche 1/)).toBeTruthy();
  expect(screen.getAllByRole("listitem")[0].getAttribute("aria-current")).toBe("step");
  s = run({ ...s, rung: [] }, { type: "ring", bellId: "b2" });
  rerender(<Timeline tl={timeline(s)} />);
  expect(screen.getByText(/résolution en cours/)).toBeTruthy();
  expect(screen.getAllByRole("listitem")[1].getAttribute("aria-current")).toBe("step");
  s = run(run(s, { type: "conclude", winner: "village", notes: "", solos: [] }), { type: "endGame", message: "Bravo" });
  rerender(<Timeline tl={timeline(s)} />);
  expect(screen.getByText(/On est ici : 🏁 Partie terminée/)).toBeTruthy();
});
