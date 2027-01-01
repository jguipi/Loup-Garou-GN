// Faux PeerJS en mémoire : pas de réseau, un seul "serveur" par test.
//   vi.mock("peerjs", async () => ({ default: (await import("/src/testing/fakePeer.js")).FakePeer }));
// Le registre est sur globalThis : il survit à vi.resetModules().
const hub = (globalThis.__fakePeerHub ??= { peers: new Map(), n: 0 });
export const resetFakePeers = () => { hub.peers.clear(); };

class Emitter {
  #h = {};
  on(event, fn) { (this.#h[event] ??= []).push(fn); return this; }
  emit(event, ...args) { (this.#h[event] || []).forEach((fn) => fn(...args)); }
}
const later = (fn) => setTimeout(fn, 0);

class FakeConn extends Emitter {
  constructor(peer, remotePeer, metadata) { super(); Object.assign(this, { peer, remotePeer, metadata, open: false, other: null }); }
  send(msg) {
    const copy = structuredClone(msg); // comme le vrai transport : rien n'est partagé par référence
    later(() => { if (this.open && this.other?.open) this.other.emit("data", copy); });
  }
  close() {
    if (!this.open) return;
    this.open = false;
    const other = this.other;
    later(() => { this.emit("close"); if (other?.open) { other.open = false; other.emit("close"); } });
  }
}

export class FakePeer extends Emitter {
  constructor(id) {
    super();
    this.id = id || "anon-" + ++hub.n;
    this.conns = new Set();
    later(() => {
      if (this.destroyed) return;
      if (hub.peers.has(this.id)) return this.emit("error", { type: "unavailable-id" });
      hub.peers.set(this.id, this);
      this.emit("open", this.id);
    });
  }
  connect(id, { metadata } = {}) {
    const client = new FakeConn(this, id, metadata);
    later(() => {
      const target = hub.peers.get(id);
      if (!target) return this.emit("error", { type: "peer-unavailable" });
      const server = new FakeConn(target, this.id, metadata);
      client.other = server; server.other = client;
      this.conns.add(client); target.conns.add(server);
      target.emit("connection", server);
      later(() => { server.open = client.open = true; server.emit("open"); client.emit("open"); });
    });
    return client;
  }
  reconnect() {}
  destroy() {
    this.destroyed = true;
    if (hub.peers.get(this.id) === this) hub.peers.delete(this.id);
    this.conns.forEach((c) => c.close());
  }
}
