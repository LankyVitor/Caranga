// Uso: ARCHIVE_PASSPHRASE='sua frase' node decrypt.mjs arquivo.enc [saida]
// Decifra um arquivo do arquivamento (por exemplo, o backup .dump) para uso na restauração manual.
import fs from "node:fs/promises";
import { decrypt } from "./lib/crypto.mjs";

const [src, dst] = process.argv.slice(2);
const pass = process.env.ARCHIVE_PASSPHRASE;
if (!src || !pass) { console.error("Uso: ARCHIVE_PASSPHRASE='frase' node decrypt.mjs arquivo.enc [saida]"); process.exit(2); }
try {
  const out = decrypt(await fs.readFile(src), pass);
  const target = dst || src.replace(/\.enc$/, "");
  await fs.writeFile(target, out);
  console.log(`Decifrado: ${target} (${out.length} bytes)`);
} catch (e) { console.error("Falha:", e.message); process.exit(1); }
