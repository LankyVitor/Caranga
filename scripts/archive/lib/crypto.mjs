// Criptografia dos arquivos: AES-256-GCM, chave derivada da frase-senha por PBKDF2-SHA256.
// Formato: "CDMENC1\0"(8) | iterações(4, big-endian) | salt(16) | iv(12) | texto cifrado | tag(16)
// O cabeçalho (primeiros 12 bytes) é autenticado (AAD). O navegador decifra com WebCrypto no mesmo formato.
import crypto from "node:crypto";

const MAGIC = Buffer.from("CDMENC1\0", "latin1");
export const ITERATIONS = 210000;
const HEAD = 40;

export function encrypt(plain, passphrase, iterations = ITERATIONS) {
  if (!passphrase || passphrase.length < 12) throw new Error("Frase-senha muito curta (mínimo 12 caracteres; recomendado 24+)");
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const it = Buffer.alloc(4);
  it.writeUInt32BE(iterations);
  const aad = Buffer.concat([MAGIC, it]);
  const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, "sha256");
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([aad, salt, iv, ct, c.getAuthTag()]);
}

export function decrypt(buf, passphrase) {
  if (buf.length < HEAD + 16 || !buf.subarray(0, 8).equals(MAGIC)) throw new Error("Arquivo não reconhecido (não é um arquivo do arquivamento)");
  const iterations = buf.readUInt32BE(8);
  const salt = buf.subarray(12, 28);
  const iv = buf.subarray(28, 40);
  const tag = buf.subarray(buf.length - 16);
  const ct = buf.subarray(HEAD, buf.length - 16);
  const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, "sha256");
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAAD(buf.subarray(0, 12));
  d.setAuthTag(tag);
  try {
    return Buffer.concat([d.update(ct), d.final()]);
  } catch {
    throw new Error("Frase-senha incorreta ou arquivo corrompido");
  }
}
