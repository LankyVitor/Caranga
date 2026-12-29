import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compareFingerprints } from "../lib/fingerprint.mjs";
import { encrypt } from "../lib/crypto.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = () => ({
  tabelas: { products: { linhas: 3, md5: "aaa" }, movements: { linhas: 10, md5: "bbb" } },
  auth_users: { linhas: 1, md5: "ccc" },
  permissoes: "ppp",
  estrutura: { tabelas: 2, funcoes: 58, politicas: 24, gatilhos: 9, indices: 30, tabelas_com_rls: 2, tipos_enum: 3 },
});

test("impressões idênticas: nenhuma diferença", () => { assert.deepEqual(compareFingerprints(base(), base()), []); });

test("detecta linha perdida, conteúdo alterado, tabela ausente e tabela extra", () => {
  const got = base();
  got.tabelas.products.linhas = 2;          // linha perdida
  got.tabelas.movements.md5 = "zzz";        // mesmo nº de linhas, conteúdo diferente
  const d = compareFingerprints(base(), got);
  assert.ok(d.some((x) => /products: 3 linhas no backup, 2/.test(x)));
  assert.ok(d.some((x) => /movements: conteúdo difere/.test(x)));
  delete got.tabelas.products; got.tabelas.extra = { linhas: 1, md5: "x" };
  const d2 = compareFingerprints(base(), got);
  assert.ok(d2.some((x) => /tabela ausente.*products/.test(x)) && d2.some((x) => /tabela inesperada.*extra/.test(x)));
});

test("detecta usuários, permissões e estrutura diferentes (ex.: políticas de segurança perdidas)", () => {
  const got = base(); got.auth_users.md5 = "outro"; got.permissoes = "qqq"; got.estrutura.politicas = 20; got.estrutura.funcoes = 57;
  const d = compareFingerprints(base(), got);
  assert.ok(d.some((x) => /permissões de acesso/.test(x)) && d.some((x) => /auth.users/.test(x)) && d.some((x) => /estrutura.politicas: backup 24, restaurado 20/.test(x)) && d.some((x) => /estrutura.funcoes/.test(x)));
});

test("ferramenta decrypt.mjs: decifra com a frase certa e recusa a errada", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dec-"));
  const f = path.join(dir, "backup.dump.enc");
  await fs.writeFile(f, encrypt(Buffer.from("PGDMP-conteudo-de-teste"), "frase-de-teste-bem-longa-123", 1000));
  const run = (pass) => spawnSync("node", [path.join(here, "..", "decrypt.mjs"), f], { env: { ...process.env, ARCHIVE_PASSPHRASE: pass }, encoding: "utf8" });
  const ok = run("frase-de-teste-bem-longa-123");
  assert.equal(ok.status, 0);
  assert.equal((await fs.readFile(path.join(dir, "backup.dump"))).toString(), "PGDMP-conteudo-de-teste");
  const bad = run("frase-errada-bem-longa-99999");
  assert.notEqual(bad.status, 0); assert.match(bad.stderr, /incorreta ou arquivo corrompido/);
});
