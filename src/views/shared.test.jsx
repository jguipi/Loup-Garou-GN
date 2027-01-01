// @vitest-environment jsdom
// Petits outils des vues : horloge, message d'erreur des règles, bip.
import { test, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { formatClock, useAction, Msg, beep } from "./shared.jsx";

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
