// Hachage PBKDF2 pour le mot de passe MJ et les PIN. Porte d'entrée, pas une vraie sécurité :
// les données restent lisibles dans le navigateur de l'ordinateur partagé.
const enc = new TextEncoder();
const b64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

export async function hashSecret(secret, salt = b64(crypto.getRandomValues(new Uint8Array(16)))) {
  if (!crypto.subtle) throw new Error("Ouvre l'app en HTTPS (ou localhost) pour protéger le mot de passe.");
  const key = await crypto.subtle.importKey("raw", enc.encode(String(secret)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100_000, hash: "SHA-256" }, key, 256);
  return { salt, hash: b64(bits) };
}

export async function verifySecret(secret, stored) {
  if (!stored?.salt) return false;
  return (await hashSecret(secret, stored.salt)).hash === stored.hash;
}
