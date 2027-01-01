// @vitest-environment jsdom
// La caméra doit être coupée quand on quitte la page, même si elle finit de s'ouvrir après.
import React from "react";
import { test, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import Recorder from "./Recorder.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fakeCamera() {
  const track = { stop: vi.fn(), label: "", kind: "video" };
  const stream = { getTracks: () => [track], getAudioTracks: () => [], getVideoTracks: () => [track] };
  let open;
  const getUserMedia = vi.fn(() => new Promise((resolve) => { open = () => resolve(stream); }));
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  return { track, open: () => open(), getUserMedia };
}

test("quitter la page coupe la caméra déjà ouverte", async () => {
  const cam = fakeCamera();
  const { unmount } = render(<Recorder name="Ana" />);
  cam.open();
  await screen.findByRole("button", { name: "Commencer" });
  unmount();
  expect(cam.track.stop).toHaveBeenCalled();
});

test("quitter la page avant la fin de l'ouverture coupe la caméra dès qu'elle arrive", async () => {
  const cam = fakeCamera();
  const { unmount } = render(<Recorder name="Ana" />);
  await vi.waitFor(() => expect(cam.getUserMedia).toHaveBeenCalled());
  unmount();
  cam.open();
  await vi.waitFor(() => expect(cam.track.stop).toHaveBeenCalled());
});
