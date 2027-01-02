import React, { useEffect, useRef, useState } from "react";
import { go, useSession, useStatus } from "../session.jsx";
import { readBackup, downloadBackup } from "../game/backup.js";
import { loadReplica, useGame } from "../game/store.js";

export default function Home() {
  const { host, replaceGame, sync } = useSession();
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const [replica, setReplica] = useState(null);
  useEffect(() => { loadReplica().then(setReplica); }, []);
  // On propose la copie seulement si elle apporte quelque chose : pas de partie ici, autre partie, ou copie plus récente.
  const hostState = host?.getState();
  const offerReplica = replica && (!hostState || hostState.config.code !== replica.state.config.code || hostState.events.length < replica.state.events.length);

  async function restore(event) {
    try {
      const file = event.target.files?.[0];
      if (!file) return;
      const saved = await readBackup(file);
      if (host && !window.confirm("Remplacer la partie enregistrée dans ce navigateur par ce fichier ?")) return;
      replaceGame(saved);
      go("#/salle");
    } catch (e) { setError(e.message); }
  }

  return (
    <main className="game home">
      <header className="bar"><h1>Loup-Garou : la nuit des secrets</h1><a href="#/classement">Classement</a></header>
      <p className="muted">Un jeu qui se déroule en arrière-plan de la soirée.</p>
      {host && <Current host={host} sync={sync} />}
      <section className="panel">
        <h2>{host ? "Autre partie" : "Commencer"}</h2>
        <div className="row">
          <button onClick={() => go("#/nouvelle")}>Démarrer une partie</button>
          <button className="secondary" onClick={() => fileRef.current.click()}>Reprendre depuis un fichier</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={restore} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {offerReplica && (
        <section className="panel">
          <h2>Copie de secours sur cet appareil</h2>
          <p>Partie <strong className="code">{replica.state.config.code}</strong> · {replica.state.players.length} joueurs · {replica.state.events.length} événements · copiée {replica.savedAt ? new Date(replica.savedAt).toLocaleString("fr-CA") : "à une date inconnue"}. Les vidéos n'y sont pas.</p>
          {hostState && hostState.config.code === replica.state.config.code && <p className="warn">Cet ordinateur a la même partie, mais avec moins d'événements que la copie.</p>}
          <div className="row">
            <button onClick={() => { if (!host || window.confirm("Remplacer la partie de ce navigateur par cette copie ?")) { replaceGame(replica.state); go("#/salle"); } }}>Reprendre ici (cet appareil devient l'ordinateur partagé)</button>
            <button className="secondary" onClick={() => downloadBackup(replica.state, "copie-mj")}>Télécharger la copie (JSON)</button>
          </div>
          <p className="muted">Utilise ceci si l'ordinateur partagé est tombé. Ferme d'abord l'ancien : deux ordinateurs avec la même partie se gênent. Les joueurs gardent leur PIN. Les confessions déjà enregistrées restent sur l'ancien ordinateur.</p>
        </section>
      )}
      {!host && (
        <section className="panel">
          <h2>Suivre la partie en tant que MJ</h2>
          <p className="muted">Sur un deuxième appareil : ouvre le tableau du MJ, entre le code de la partie et ton mot de passe.</p>
          <button className="secondary" onClick={() => go("#/mj")}>Tableau du MJ</button>
        </section>
      )}
      <section className="panel">
        <h2>Autour du jeu</h2>
        <div className="row">
          <a className="button secondary" href="../">Règles, fiches et cartes</a>
          <button className="secondary" onClick={() => go("#/ecran")}>Écran de la maison</button>
          <button className="secondary" onClick={() => go("#/classement")}>Classement</button>
          <button className="secondary" onClick={() => go("#/confessionnal")}>Confessionnal libre</button>
        </div>
      </section>
      <p className="muted">Projet de fans, non affilié à Blood on the Clocktower ni aux Loups-Garous de Thiercelieux.</p>
    </main>
  );
}

function Current({ host, sync }) {
  const state = useGame(host);
  const status = useStatus(sync);
  return (
    <section className="panel">
      <h2>Partie en cours</h2>
      <p>{state.players.length} joueurs · code <strong className="code">{state.config.code}</strong> · liaison MJ : {status}</p>
      <div className="row">
        <button onClick={() => go("#/salle")}>Ouvrir la salle de jeu</button>
        <button className="secondary" onClick={() => go("#/mj")}>Tableau du MJ</button>
        <button className="secondary" onClick={() => downloadBackup(state)}>Sauvegarder (fichier)</button>
      </div>
    </section>
  );
}
