import { test, assert } from "vitest";
import { apply, newState } from "../../game/engine.js";
import { montageManifest, montageReadme } from "../../game/montage.js";
import { recapFile } from "../../game/recap.js";
import { createClipsArchive } from "./zip.js";

// Lit le ZIP par son répertoire central, sans bibliothèque. Les entrées ne sont pas compressées.
function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.strictEqual(v.getUint32(end, true), 0x06054b50, "fin de répertoire");
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    assert.strictEqual(v.getUint32(at, true), 0x02014b50);
    const size = v.getUint32(at + 24, true), nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    assert.strictEqual(v.getUint32(local, true), 0x04034b50);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    files[name] = bytes.subarray(start, start + size);
    at += 46 + nameLen;
  }
  return files;
}
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const text = (b) => new TextDecoder().decode(b);

test("le ZIP des confessions contient le manifeste, le récap et les clips, octet pour octet", async () => {
  let n = 0;
  const env = { now: () => new Date(Date.UTC(2026, 11, 31, 20, 30, n++)).toISOString(), id: () => `id${n++}`, rng: () => 0.9 };
  let s = newState({ code: "ABCD", gm: {}, bells: [], players: ["Voyante", "Loup simple"].map((role, i) => ({ name: "J" + i, role })) }, env);
  s = apply(s, { type: "confession", actor: s.players[0].id, clipId: "J0/clip-1.webm", context: "libre" }, env);
  const video = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253]);
  const clips = [{ folderName: "J0", fileName: "clip-1.webm", name: "J0" }];
  const manifest = montageManifest(s, clips);
  // Même assemblage que l'onglet Fin du tableau MJ.
  const extra = [
    { path: "manifest.json", file: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }) },
    { path: "LISEZMOI-montage.md", file: new Blob([montageReadme(manifest)], { type: "text/markdown" }) },
    { path: "recap-ia.md", file: new Blob([recapFile(s)], { type: "text/markdown" }) },
  ];
  const blob = await createClipsArchive([...extra, { ...clips[0], file: new Blob([video]) }]);
  assert.strictEqual(blob.type, "application/zip");
  const files = unzip(await bytesOf(blob));
  assert.deepEqual(Object.keys(files), ["manifest.json", "LISEZMOI-montage.md", "recap-ia.md", "J0/clip-1.webm"]);
  assert.deepEqual([...files["J0/clip-1.webm"]], [...video]);
  assert.strictEqual(JSON.parse(text(files["manifest.json"])).confessions[0].file, "J0/clip-1.webm");
  assert.match(text(files["recap-ia.md"]), /^# Récap de partie/);
});

test("le CRC32 stocké est le bon (valeur connue de « 123456789 »)", async () => {
  const blob = await createClipsArchive([{ path: "a.txt", file: new Blob(["123456789"]) }]);
  const bytes = await bytesOf(blob);
  assert.strictEqual(new DataView(bytes.buffer).getUint32(14, true), 0xcbf43926);
});

test("un ZIP sans clip reste valide, un nom accentué est conservé", async () => {
  assert.deepEqual(Object.keys(unzip(await bytesOf(await createClipsArchive([])))), []);
  const files = unzip(await bytesOf(await createClipsArchive([{ path: "Élodie/été.webm", file: new Blob(["x"]) }])));
  assert.deepEqual(Object.keys(files), ["Élodie/été.webm"]);
});
