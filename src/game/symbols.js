// Symboles de meute : ce qui permet à un loup d'en reconnaître un autre (game.md, section 4). Liste locale, rien n'est envoyé nulle part.
// Un symbole est un texte prêt à lire pour les loups : quoi faire ou dire, et ce que l'autre loup répond. Pas de tiret cadratin.
// Un objet caché doit être remis à la main : il est écarté en partie sans MJ, où personne ne peut le distribuer.

const geste = (text) => ({ kind: "geste", text: `Geste : ${text} en terminant une phrase. Un loup qui le voit le refait peu après.` });
const phrase = (say, answer) => ({ kind: "phrase", text: `Phrase de code : dis à quelqu'un « ${say} ». Un loup répond « ${answer} ».` });
const objet = (text) => ({ kind: "objet", text: `Objet caché : ${text}. Un loup le montre en le laissant voir une seconde.` });

export const SYMBOLS = [
  geste("tourne la main en rond sur ton ventre, comme après un bon repas"),
  geste("touche le lobe de ton oreille gauche"),
  geste("gratte-toi le coude droit"),
  geste("pose deux doigts sur ta clavicule"),
  geste("frotte-toi le menton deux fois"),
  geste("croise tes pouces une seconde"),
  geste("tapote deux fois ta cuisse du bout des doigts"),
  geste("passe la main dans tes cheveux, de l'arrière vers l'avant"),
  geste("touche ton poignet, comme pour regarder une montre"),
  geste("tire doucement sur le col de ton vêtement"),
  phrase("Tu veux de la bière, du vin ou de l'eau ?", "Avec plaisir !"),
  phrase("La lune est belle ce soir", "Elle l'était hier aussi"),
  phrase("Il fait chaud ici, non ?", "Pas autant que dans la cuisine"),
  phrase("Quelqu'un a un chargeur ?", "Le mien est resté à la maison"),
  phrase("On met de la musique ?", "Seulement si c'est du jazz"),
  phrase("Tu connais une bonne blague ?", "Une seule, mais je la garde"),
  phrase("Il reste des chips ?", "Je regarde dans le placard"),
  phrase("Ça te dit de prendre l'air ?", "Donne-moi deux minutes"),
  phrase("C'est qui qui conduit ce soir ?", "Pas moi, j'ai bu de l'eau"),
  phrase("Tu as vu l'heure ?", "Le temps passe vite quand on s'amuse"),
  objet("un petit autocollant de lune collé au dos du badge"),
  objet("une solleil dessinée au stylo sur le poignet"),
  objet("un élastique à cheveux porté au poignet")
];

// Un symbole au hasard. auto : partie sans MJ, sans objet caché. not : le symbole à ne pas répéter (bouton « Suggérer »).
export function suggestSymbol({ auto = false, not = "", rng = Math.random } = {}) {
  const pool = SYMBOLS.filter((s) => !(auto && s.kind === "objet") && s.text !== not);
  return pool[Math.floor(rng() * pool.length)].text;
}
