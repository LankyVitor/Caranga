// Decifra, no navegador, os arquivos do arquivamento (mesmo formato de scripts/archive/lib/crypto.mjs).
// A frase-senha nunca sai do navegador.
export async function decryptArchive(buf: ArrayBuffer, passphrase: string): Promise<Uint8Array> {
  const u8 = new Uint8Array(buf);
  const magic = [0x43, 0x44, 0x4d, 0x45, 0x4e, 0x43, 0x31, 0x00]; // "CDMENC1\0"
  if (u8.length < 56 || magic.some((b, i) => u8[i] !== b)) throw new Error("Arquivo não reconhecido (não é um arquivo do arquivamento)");
  const iterations = new DataView(buf).getUint32(8);
  const salt = u8.slice(12, 28);
  const iv = u8.slice(28, 40);
  const data = u8.slice(40); // texto cifrado + tag de 16 bytes
  const aad = u8.slice(0, 12);
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, key, data));
  } catch {
    throw new Error("Frase-senha incorreta ou arquivo corrompido");
  }
}
