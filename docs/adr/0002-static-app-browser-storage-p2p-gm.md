# Static app on GitHub Pages, browser storage, peer-to-peer GM link

The app is published on GitHub Pages, so there is no server. The shared computer (host) keeps the game state and the confession clips in IndexedDB. The GM can follow from a second device over a PeerJS (WebRTC) link where the host is the source of truth.

Why: the party needs zero install and a public URL. Players share one screen, so one browser holding the state is enough. Clips stay on the host, the remote GM only sees counts.

Consequences:
- Resume after a crash relies on IndexedDB plus a backup JSON downloaded at each bell. Video clips are not in that file.
- Connecting the GM device needs Internet once (PeerJS public broker for signaling). The game runs if it drops.
- The GM password and PINs are hashed but the data is readable in the host browser. They are a gate, not security.
- Routing is by hash because Pages has no SPA fallback.
- The old Node server and `recordings/<Guest name>/` folders (0001) are gone. Old files stay in the git-ignored `confessionnal/recordings/`.
