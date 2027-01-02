// Outils de la démo : fenêtres placées côte à côte, bouton Pause, joueurs robots qui jouent par l'interface.
// Réglages (variables d'environnement) : DEMO_DELAY = ms entre deux gestes (50), DEMO_MANCHE = durée minimale d'une manche en secondes (0 : aussi vite que possible),
// DEMO_HEADLESS = 1 pour jouer sans fenêtre (vérification), DEMO_HOLD = 1 pour garder les fenêtres ouvertes à la fin.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect } from "../fixtures.js";
import { recapFile } from "../../src/game/recap.js";

export const PIN = "1234";
export const PASSWORD = "secret1";
// Scénario de scenarios.md par son numéro : DEMO_SCENARIO=7 npm run demo (14 par défaut). Quand il a deux effectifs (« 14 à 15 joueurs »), le plus petit.
export const SCENARIO = process.env.DEMO_SCENARIO || "14";

const DELAY = Number(process.env.DEMO_DELAY ?? 50);
const MANCHE_MS = Number(process.env.DEMO_MANCHE ?? 0) * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Bouton (et touche Espace) injecté dans chaque fenêtre. Les minuteurs réels sont gardés avant que la fausse horloge ne les remplace.
const PAUSE_BUTTON = () => {
  const every = window.setInterval.bind(window);
  addEventListener("DOMContentLoaded", () => {
    if (window !== window.top || document.getElementById("demo-pause")) return;
    const b = document.createElement("button");
    b.id = "demo-pause";
    b.style.cssText = "position:fixed;right:10px;bottom:10px;z-index:2147483647;padding:8px 14px;font:700 15px system-ui;border:0;border-radius:8px;color:#fff;cursor:pointer;opacity:.92";
    const show = (paused) => { b.textContent = paused ? "▶ Reprendre (Espace)" : "⏸ Pause (Espace)"; b.style.background = paused ? "#1e8e3e" : "#c0392b"; };
    show(false);
    const toggle = async () => show(await window.__demoToggle());
    b.onclick = toggle;
    // Espace met en pause et reprend. Capturé avant le jeu, et le bouton qui a le focus ne se déclenche pas à la place.
    const space = (e) => e.code === "Space" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.isContentEditable;
    addEventListener("keydown", (e) => { if (space(e)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) toggle(); } }, true);
    addEventListener("keyup", (e) => { if (space(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    every(async () => show(await window.__demoPaused()), 400);
    document.body.append(b);
  });
};

export const today = (h, m, s = 0) => { const date = new Date(); date.setHours(h, m, s, 0); return date; };

export class Demo {
  paused = false;
  pages = [];
  names = []; // J1… selon le scénario choisi, connu à la création de la partie

  constructor(context, { clock = true } = {}) { this.context = context; this.useClock = clock; }

  // À appeler avant d'ouvrir la première page : bouton Pause, et fausse horloge. Elle se fige avec la pause : sinon le clavier du PIN
  // se refermerait (30 s) et la cloche sonnerait pendant que tu regardes.
  async init({ startAt = today(20, 29, 30) } = {}) {
    await this.context.exposeFunction("__demoToggle", () => this.toggle());
    await this.context.exposeFunction("__demoPaused", () => this.paused);
    await this.context.addInitScript(PAUSE_BUTTON);
    if (this.useClock) await this.context.clock.install({ time: startAt });
  }

  // Pause : les gestes s'arrêtent, et l'horloge du jeu aussi.
  async toggle() {
    this.paused = !this.paused;
    if (this.useClock && this.pages[0]) {
      if (this.paused) await this.context.clock.pauseAt((await this.pages[0].evaluate(() => Date.now())) + 50);
      else await this.context.clock.resume();
    }
    return this.paused;
  }

  async gate() { while (this.paused) await sleep(150); }
  async step(action) {
    await this.gate();
    const result = await action();
    await sleep(DELAY);
    return result;
  }
  click = (locator) => this.step(() => { if (process.env.DEMO_LOG) console.log("click", String(locator)); return locator.click(); });
  fill = (locator, text) => this.step(() => { if (process.env.DEMO_LOG) console.log("fill", String(locator)); return locator.fill(text); });
  type = (page, text) => this.step(() => page.keyboard.type(text, { delay: 20 }));
  // Attente qui respecte la pause.
  async wait(ms) { for (let left = ms; left > 0; left -= 100) { await this.gate(); await sleep(Math.min(100, left)); } }

  // Une fenêtre de plus, dans le même navigateur : elle partage la partie avec les autres (même stockage).
  async openWindow(opener, hash) {
    const [page] = await Promise.all([opener.waitForEvent("popup"), opener.evaluate((url) => window.open(url, "_blank", "popup=yes,width=700,height=800"), `/jeu/${hash}`)]);
    await page.waitForLoadState();
    this.register(page);
    return page;
  }
  register(page) { this.pages.push(page); page.on("dialog", (dialog) => dialog.accept()); page.on("pageerror", (e) => console.log(`ERREUR DANS LA PAGE : ${e.message}`)); return page; } // les « Confirmer ? » du jeu sont acceptés

  // Place les fenêtres côte à côte sur l'écran.
  async tile() {
    const n = this.pages.length;
    for (const [i, page] of this.pages.entries()) {
      try {
        const [w, h, left, top] = await page.evaluate(() => [screen.availWidth, screen.availHeight, screen.availLeft || 0, screen.availTop || 0]);
        const cdp = await this.context.newCDPSession(page);
        const { windowId } = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal", left: left + Math.round((i * w) / n), top, width: Math.round(w / n), height: h } });
      } catch { /* sans fenêtre (mode sans affichage) : rien à placer */ }
    }
  }

  // ---------- création ----------
  async createGame(page, { auto }) {
    await page.goto("/jeu/#/nouvelle");
    if (auto) await page.getByLabel(/Jouer sans maître du jeu/).check();
    await page.getByRole("button", { name: "Charger un scénario…" }).click();
    const pick = page.getByRole("button", { name: new RegExp(`^Choisir ${SCENARIO}\\. `) }).first();
    const count = Number((await pick.getAttribute("aria-label")).match(/\((\d+) joueurs\)/)[1]);
    await pick.click();
    this.names = Array.from({ length: count }, (_, i) => `J${i + 1}`);
    for (const [i, name] of this.names.entries()) await page.getByLabel(`Nom du joueur ${i + 1}`, { exact: true }).fill(name);
    if (!auto) {
      await page.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD);
      await page.getByLabel("Encore une fois").fill(PASSWORD);
    }
    await page.getByRole("button", { name: "Lancer la partie" }).click();
    await expect(page.getByRole("heading", { name: "C'est qui ? Touche ton nom." })).toBeVisible();
  }

  async openGm(page) {
    await page.getByLabel("Mot de passe").fill(PASSWORD);
    await page.getByRole("button", { name: "Ouvrir le tableau" }).click();
    await expect(page.getByRole("heading", { name: /Tableau du MJ/ })).toBeVisible();
  }

  // ---------- un joueur robot ----------
  // Se connecte avec son PIN, vote contre le premier joueur proposé (tout le village vise la même personne), joue ses pouvoirs, repart.
  async playerRound(room, name, { manche }) {
    await this.enter(room, name);
    const first = manche === 1;
    await this.dismiss(room);
    if (first) { await this.click(room.getByRole("button", { name: /Découvrir mon rôle/ })); await this.wait(300); }

    await this.click(room.getByRole("button", { name: "Voter", exact: true }));
    const votes = room.getByRole("button", { name: /^Voter J\d/ });
    if ((await votes.count()) && (await votes.first().isEnabled())) await this.click(votes.first());

    await this.click(room.getByRole("button", { name: "Mon pouvoir", exact: true }));
    await this.usePowers(room, manche);

    if (manche === 1 && this.names.indexOf(name) === 2) {
      await this.click(room.getByRole("button", { name: "Rumeur", exact: true }));
      await this.fill(room.getByPlaceholder("Je pense que ___ est un loup."), "J1 parle beaucoup pour ne rien dire.");
      await this.click(room.getByRole("button", { name: "Déposer dans la boîte" }));
    }
    await this.click(room.getByRole("button", { name: /Quitter/ }));
  }

  // Touche son nom, tape son PIN (deux fois à la première connexion). Le clavier se referme après 30 s sans geste : on recommence alors.
  async enter(room, name) {
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.click(room.getByRole("button", { name: new RegExp(`^${name}\\b`) }));
      const firstTime = await room.getByText(/Première connexion/).isVisible();
      await this.type(room, PIN);
      if (firstTime) await this.type(room, PIN);
      if (await room.getByRole("navigation", { name: "Menu du joueur" }).waitFor({ timeout: 3000 }).then(() => true, () => false)) return;
    }
    await expect(room.getByRole("navigation", { name: "Menu du joueur" })).toBeVisible();
  }

  // Fenêtres « Tu es un fantôme », « Tu es amoureux(se) »… à fermer.
  async dismiss(room) {
    for (let i = 0; i < 3; i++) {
      const ok = room.getByRole("button", { name: "Compris" });
      if (!(await ok.first().isVisible().catch(() => false))) return;
      await this.click(ok.first());
    }
  }

  // Joue chaque pouvoir disponible de l'onglet « Mon pouvoir » : cibles, choix, question, puis le dernier bouton (Valider / Envoyer).
  async usePowers(room, manche) {
    const open = room.locator("fieldset.power:not([disabled])");
    const legends = (await open.locator("legend").allTextContents()).map((t) => t.replace(/\(.*$/, "").trim());
    for (const legend of legends) {
      const set = open.filter({ has: room.locator("legend", { hasText: legend }) }).first(); // la légende, pas le texte du formulaire (« Carte Attaque en plus » est aussi un choix de quête)
      if (!(await set.count())) continue;
      const grids = set.locator(".grid");
      if (/Avantage des loups|Ton bonus de quête/.test(legend)) {
        // quête : un choix (Brouillard / Veto selon la manche, Immunité pour le bonus), puis une cible si elle apparaît
        const choices = grids.first().locator("button");
        await this.click(choices.nth(legend.startsWith("Ton bonus") ? 0 : 1 + (manche % 2) * 2));
        if ((await grids.count()) > 1) await this.click(grids.nth(1).locator("button").first());
      } else if (/Bonus de ton équipe/.test(legend)) {
        await this.click(grids.first().locator("button").first());
      } else {
        const targets = grids.first().locator("button");
        const n = await targets.count();
        for (let k = 0; k < Math.min(n, 3); k++) await this.click(targets.nth((manche + k) % n));
        const choice = set.locator(".row button");
        if (await choice.count()) await this.click(choice.first());
        const question = set.locator("input");
        if (await question.count()) await this.fill(question.first(), "Est-ce qu'il y a un loup parmi nous ?");
      }
      const submit = set.locator("button").last();
      if (await submit.isEnabled()) await this.click(submit);
    }
  }

  // Tous les joueurs passent à tour de rôle sur l'ordinateur de la salle.
  async everyoneVotes(room, manche) {
    for (const name of this.names) await this.playerRound(room, name, { manche });
  }

  // Attend la fin du temps prévu pour la manche (sans dépasser si les gestes ont déjà pris plus).
  async paceTo(start) { await this.wait(Math.max(0, MANCHE_MS - (Date.now() - start))); }

  // Garde la partie pour la relire : le récap (même fichier que le bouton « Exporter le récap pour l'IA ») et l'état complet.
  // Les rôles secrets y sont, mais ce sont des parties de démo (joueurs J1 à J8) : on peut les versionner. Jamais une vraie partie.
  readState(page) {
    return page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("nuit-des-secrets");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { const get = open.result.transaction("kv").objectStore("kv").get("game"); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); };
    }));
  }

  // Saute, sur la fausse horloge, jusqu'à 2 s après la prochaine cloche (partie sans MJ) : l'ordinateur de la salle la sonne et résout.
  async ringNextBell(page) {
    const state = await this.readState(page);
    const bell = state.config.bells.filter((b) => !state.rung.includes(b.id)).sort((a, b) => a.at.localeCompare(b.at))[0];
    await this.context.clock.fastForward(Date.parse(bell.at) + 2000 - (await page.evaluate(() => Date.now())));
  }

  async saveGame(page, name) {
    const state = await this.readState(page);
    const dir = fileURLToPath(new URL("./sorties/", import.meta.url));
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}${name}-recap.md`, recapFile(state));
    writeFileSync(`${dir}${name}-partie.json`, JSON.stringify(state, null, 2));
    console.log(`Partie gardée : e2e/demo/sorties/${name}-recap.md`);
  }

  async finish(page, name) {
    await this.saveGame(page, name);
    await this.wait(8000);
    if (process.env.DEMO_HOLD) await page.pause();
  }
}
