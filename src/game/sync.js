// Liaison pair à pair entre l'ordinateur partagé (hôte) et l'appareil du MJ, avec PeerJS.
// Le serveur public de PeerJS ne sert qu'à mettre les deux appareils en relation. Les données passent en direct.
import Peer from "peerjs";
import { verifySecret } from "./crypto.js";
import { PLAYER_COMMANDS, publicView } from "./engine.js";
import { createRemoteStore } from "./store.js";

const peerId = (code) => "lgn-" + String(code).toLowerCase();

function statusBox() {
  let value = "connexion";
  const subs = new Set();
  return {
    get: () => value,
    set(next) { if (next !== value) { value = next; subs.forEach((fn) => fn()); } },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

export function startHost(store) {
  const status = statusBox();
  const clients = new Set();
  const screens = new Set(); // écrans de la maison : lecture seule, vue publique seulement
  let peer, stopped = false;

  const connect = () => {
    if (stopped) return;
    peer = new Peer(peerId(store.getState().config.code));
    peer.on("open", () => status.set("en ligne"));
    peer.on("disconnected", () => { status.set("connexion"); if (!stopped) peer.reconnect(); });
    peer.on("error", (error) => {
      status.set("hors ligne");
      // L'ancien onglet tient encore l'identifiant : on réessaie plus tard.
      if (["unavailable-id", "network", "server-error", "socket-error"].includes(error.type)) setTimeout(() => { peer.destroy(); connect(); }, 5000);
    });
    peer.on("connection", (conn) => {
      if (conn.metadata?.role === "screen") {
        conn.on("open", () => { screens.add(conn); conn.send({ type: "public", view: publicView(store.getState()) }); });
        conn.on("close", () => screens.delete(conn));
        return; // aucune commande acceptée d'un écran
      }
      let authed = false;
      conn.on("data", async (msg) => {
        if (msg.type === "auth") {
          authed = await verifySecret(msg.password, store.getState().config.gm);
          if (authed) { clients.add(conn); conn.send({ type: "state", state: store.getState() }); } else conn.send({ type: "denied" });
        } else if (authed && msg.type === "cmd") {
          try {
            if (PLAYER_COMMANDS.includes(msg.cmd.type)) throw new Error("Commande réservée aux joueurs.");
            await store.dispatch(msg.cmd);
            conn.send({ type: "result", id: msg.id, ok: true });
          } catch (error) { conn.send({ type: "result", id: msg.id, ok: false, error: error.message }); }
        }
      });
      conn.on("close", () => clients.delete(conn));
    });
  };
  connect();

  const unsubscribe = store.subscribe(() => {
    clients.forEach((conn) => conn.open && conn.send({ type: "state", state: store.getState() }));
    if (screens.size) { const view = publicView(store.getState()); screens.forEach((conn) => conn.open && conn.send({ type: "public", view })); }
  });
  return { status, stop() { stopped = true; unsubscribe(); peer?.destroy(); } };
}

export function connectGm({ code, password }) {
  const status = statusBox();
  let peer, conn, stopped = false;
  const store = createRemoteStore((message) => { if (conn?.open) { conn.send(message); return true; } return false; });

  const join = () => {
    if (stopped) return;
    status.set("connexion");
    peer?.destroy();
    peer = new Peer();
    peer.on("open", () => {
      conn = peer.connect(peerId(code), { reliable: true });
      conn.on("open", () => conn.send({ type: "auth", password }));
      conn.on("data", (msg) => {
        if (msg.type === "state") { store.receive(msg.state); status.set("en ligne"); }
        else if (msg.type === "result") store.result(msg);
        else if (msg.type === "denied") { status.set("mot de passe refusé"); stopped = true; peer.destroy(); }
      });
      conn.on("close", () => { if (stopped) return; status.set("connexion"); setTimeout(join, 3000); });
    });
    peer.on("error", (error) => { status.set(error.type === "peer-unavailable" ? "partie introuvable" : "hors ligne"); setTimeout(join, 4000); });
  };
  join();
  return { store, status, stop() { stopped = true; peer?.destroy(); } };
}

// Écran de la maison : reçoit seulement la vue publique, sans mot de passe.
export function connectScreen({ code }) {
  const status = statusBox();
  let peer, view = null, stopped = false;
  const subs = new Set();
  const join = () => {
    if (stopped) return;
    status.set("connexion");
    peer?.destroy();
    peer = new Peer();
    peer.on("open", () => {
      const conn = peer.connect(peerId(code), { reliable: true, metadata: { role: "screen" } });
      conn.on("data", (msg) => { if (msg.type === "public") { view = msg.view; status.set("en ligne"); subs.forEach((fn) => fn()); } });
      conn.on("close", () => { status.set("connexion"); setTimeout(join, 3000); });
    });
    peer.on("error", (error) => { status.set(error.type === "peer-unavailable" ? "partie introuvable" : "hors ligne"); setTimeout(join, 4000); });
  };
  join();
  return {
    status,
    store: { getState: () => view, subscribe(fn) { subs.add(fn); return () => subs.delete(fn); } },
    stop() { stopped = true; peer?.destroy(); },
  };
}
