// Deux parties complètes à regarder, jouées par des robots à travers l'interface : avec MJ, puis sans MJ.
// Salle de jeu (joueurs), tableau du MJ et écran de la maison sont trois fenêtres côte à côte. Bouton « Pause » dans chacune.
//   npm run demo                      les deux parties
//   npm run demo -- -g "sans MJ"      une seule
import { test, expect } from "../fixtures.js";
import { Demo, today } from "./demo.js";

const WINNERS = [[/victoire des loups/i, "wolf"], [/Loup blanc/i, "white"], [/Joueur de flûte/i, "flute"], [/victoire du village/i, "village"]];

// Partie avec MJ : les joueurs votent et jouent leurs pouvoirs dans la salle, le MJ sonne la cloche et résout dans son tableau.
test("partie avec MJ", async ({ context, page }) => {
  const d = new Demo(context);
  await d.init();
  const room = d.register(page);
  await d.createGame(room, { auto: false });
  const gm = await d.openWindow(room, "#/mj");
  await d.openWindow(room, "#/ecran");
  await d.tile();
  await d.openGm(gm);

  for (let manche = 1; manche <= 4; manche++) {
    const start = Date.now();
    await d.everyoneVotes(room, manche);
    await d.paceTo(start);
    const winner = await gmResolve(d, gm, manche);
    if (winner || manche === 4) {
      await endGame(d, gm, winner || "village");
      await expect(room.getByText(/Partie terminée/).first()).toBeVisible();
      break;
    }
  }
  await d.finish(room, "avec-mj");
});

// Partie sans MJ : l'ordinateur de la salle sonne et résout seul. La fausse horloge saute d'une cloche à l'autre.
test("partie sans MJ", async ({ context, page }) => {
  const d = new Demo(context);
  await d.init();
  const room = d.register(page);
  await d.createGame(room, { auto: true });
  await d.openWindow(room, "#/ecran");
  await d.tile();

  for (let manche = 1; manche <= 4; manche++) {
    const start = Date.now();
    await playQuest(d, room, manche);
    await d.everyoneVotes(room, manche);
    await d.paceTo(start);
    await d.ringNextBell(room);
    await expect(room.getByText(manche < 4 ? `Manche ${manche} résolue.` : /Fin de la partie/).first()).toBeVisible({ timeout: 20000 });
    if (await room.getByText(/Fin de la partie/).count()) break;
  }
  await expect(room.getByText(/Partie terminée/).first()).toBeVisible();
  await d.finish(room, "sans-mj");
});

// Sonne la cloche, applique attaques, pouvoirs, vote et chaînes, puis ouvre la manche suivante. Rend le vainqueur si la partie est jouée.
async function gmResolve(d, gm, manche) {
  await d.click(gm.getByRole("button", { name: "Résolution", exact: true }));
  await d.click(gm.getByRole("button", { name: /Sonner la cloche/ }));
  const step = gm.locator("section.step button");
  const losses = step.filter({ hasText: /^(Perd 1 vie|Le plus voté perd 1 vie|Soin \+1|\+2 bulletins|Charmer |Convertir en loup|Appliquer)/ });
  for (let i = 0, n = await losses.count(); i < n; i++) if (await losses.nth(i).isEnabled({ timeout: 500 }).catch(() => false)) await d.click(losses.nth(i)); // la liste change à chaque clic : un bouton peut avoir disparu
  const chain = step.filter({ hasText: /^Appliquer/ }); // les effets en chaîne apparaissent après les pertes de vie
  for (let i = 0, n = await chain.count(); i < n; i++) if (await chain.nth(i).isEnabled({ timeout: 500 }).catch(() => false)) await d.click(chain.nth(i));
  await d.wait(800);
  const hint = await gm.locator("p.warn", { hasText: /Indice de fin|Décompte du conseil final/ }).first().textContent({ timeout: 1000 }).catch(() => "");
  const winner = WINNERS.find(([re]) => re.test(hint))?.[1] || "";
  if (!winner && manche < 4) await d.click(gm.getByRole("button", { name: /^Ouvrir (Manche|Conseil)/ }));
  return winner;
}

async function endGame(d, gm, winner) {
  await d.click(gm.getByRole("button", { name: "Fin de partie", exact: true }));
  await d.step(() => gm.getByLabel("Résultat annoncé par le MJ").selectOption(winner));
  await d.fill(gm.getByLabel(/Message de victoire/), "Merci d'avoir joué !");
  await d.click(gm.getByRole("button", { name: "Terminer la partie" }));
  await expect(gm.getByRole("heading", { name: /Partie terminée/ })).toBeVisible();
}

// Quête proposée à la cloche : le groupe en choisit une sur la salle, note le résultat et, si elle est réussie, désigne qui reçoit le bonus.
// La quête 1 (manche 2) réussit (bonus du village), la 2 échoue (les loups choisissent un avantage dans leur onglet).
async function playQuest(d, room, manche) {
  const play = room.getByRole("button", { name: "Jouer cette quête" });
  if (!(await play.first().isVisible().catch(() => false))) return;
  await d.click(play.first());
  const panel = room.locator("section.panel", { has: room.getByRole("heading", { name: /^🎯 Quête/ }) });
  const duel = room.getByRole("button", { name: /^L'équipe A a gagné/ });
  if (await duel.count()) { await d.click(duel); return; }
  const success = manche % 2 === 0;
  await d.click(room.getByRole("button", { name: success ? /Réussie/ : /Échouée/ }));
  if (success) await d.click(panel.locator(".grid button").first());
}
