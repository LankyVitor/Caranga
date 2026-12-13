import test from "node:test";
import assert from "node:assert/strict";
import { encrypt, decrypt } from "../lib/crypto.mjs";
import { toCSV } from "../lib/csv.mjs";

const PASS = "frase-de-teste-bem-longa-123";

test("criptografia: ida e volta", () => {
  const plain = Buffer.from("Caranguejo do Messias — ação, cliente João; valor R$ 120,00\n".repeat(50));
  const enc = encrypt(plain, PASS, 1000);
  assert.ok(!enc.includes(Buffer.from("Caranguejo")), "texto aberto vazou");
  assert.deepEqual(decrypt(enc, PASS), plain);
});

test("criptografia: senha errada e adulteração são detectadas", () => {
  const enc = encrypt(Buffer.from("segredo"), PASS, 1000);
  assert.throws(() => decrypt(enc, "outra-frase-bem-longa-999"), /incorreta ou arquivo corrompido/);
  const t1 = Buffer.from(enc); t1[t1.length - 20] ^= 1;      // corpo
  assert.throws(() => decrypt(t1, PASS), /incorreta ou arquivo corrompido/);
  const t2 = Buffer.from(enc); t2[9] ^= 1;                    // cabeçalho (AAD)
  assert.throws(() => decrypt(t2, PASS));
  assert.throws(() => decrypt(Buffer.from("lixo"), PASS), /não reconhecido/);
});

test("criptografia: frase curta é recusada; cada arquivo usa sal/iv novos", () => {
  assert.throws(() => encrypt(Buffer.from("x"), "curta"), /muito curta/);
  const a = encrypt(Buffer.from("igual"), PASS, 1000), b = encrypt(Buffer.from("igual"), PASS, 1000);
  assert.notDeepEqual(a, b);
});

test("criptografia: compatível com o WebCrypto do navegador", async () => {
  const subtle = globalThis.crypto.subtle;
  const plain = Buffer.from("Histórico de vendas — 5*2 dúzias");
  const enc = encrypt(plain, PASS, 5000);
  const iter = enc.readUInt32BE(8);
  const km = await subtle.importKey("raw", new TextEncoder().encode(PASS), "PBKDF2", false, ["deriveKey"]);
  const key = await subtle.deriveKey({ name: "PBKDF2", salt: enc.subarray(12, 28), iterations: iter, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const out = await subtle.decrypt({ name: "AES-GCM", iv: enc.subarray(28, 40), additionalData: enc.subarray(0, 12) }, key, enc.subarray(40));
  assert.equal(Buffer.from(out).toString("utf8"), plain.toString("utf8"));
});

test("CSV: separador ;, aspas, quebras de linha, BOM, nulos e datas", () => {
  const csv = toCSV([{ a: "x;y", b: 'diz "oi"', c: null, d: new Date("2026-12-12T10:00:00Z"), e: "linha1\nlinha2", f: 12.5 }]);
  assert.ok(csv.startsWith("\uFEFFa;b;c;d;e;f\r\n"));
  assert.ok(csv.includes('"x;y";"diz ""oi""";;2026-12-12T10:00:00.000Z;"linha1\nlinha2";12.5'));
  assert.equal(toCSV([], ["a", "b"]), "\uFEFFa;b\r\n");   // cabeçalho mesmo sem linhas
});
