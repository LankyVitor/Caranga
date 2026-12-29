// Teste de ponta a ponta (banco temporário + armazenamento local + dados SINTÉTICOS). Nunca use na produção.
import pg from "pg";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decrypt } from "../lib/crypto.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.TEST_DB_URL || "postgres://postgres:postgres@localhost:5432/postgres";
if (!/localhost|127\.0\.0\.1/.test(URL_)) throw new Error("Recusado: o teste só roda em banco local/temporário");
const PASS = "frase-de-teste-e2e-1234567890";
const DIR = "/tmp/arquivo-e2e";

const db = new pg.Client({ connectionString: URL_ });
await db.connect();
await db.query("drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;");
await db.query(await fs.readFile(path.join(here, "schema.sql"), "utf8"));

// ---------- dados sintéticos ----------
const mgr = (await db.query("insert into public.profiles(id, full_name, role, can_register_exits) values (gen_random_uuid(), 'Gerente Teste', 'gerente', true) returning id")).rows[0].id;
const prod = async (code, name, unit, stock, ctl, price) => {
  const id = (await db.query("insert into public.products(code, name, unit, current_stock, min_stock, stock_controlled) values ($1,$2,$3,$4,$5,$6) returning id", [code, name, unit, stock, ctl ? 1 : null, ctl])).rows[0].id;
  await db.query("insert into public.product_prices(product_id, sale_price) values ($1,$2)", [id, price]);
  return id;
};
const A = await prod(1, "Camarão", "kg", 50, true, 50);
const B = await prod(2, "Caranguejo", "dz", 20, true, 60);
const C = await prod(3, "Lula", "unidade", null, false, 18);

let n = 0;
async function move({ days, type = "saida", cust = "Restaurante do João", reverses = null, reversedAtDays = null }) {
  n++;
  const m = (await db.query(
    `insert into public.movements(type, notes, user_id, reverses_id, created_at, reversed_at, reversed_by)
     values ($1::public.movement_type, $2, $3, $4, now() - make_interval(days => $5), case when $6::int is null then null else now() - make_interval(days => $6::int) end, case when $6::int is null then null else $3::uuid end)
     returning id`, [type, `obs ${n}`, mgr, reverses, days, reversedAtDays])).rows[0].id;
  let total = 0;
  for (const [pid, qty, price] of [[A, 2, 50], [B, 0.5, 60], [C, 3, 18]]) {
    const it = (await db.query("insert into public.movement_items(movement_id, product_id, quantity) values ($1,$2,$3) returning id", [m, pid, qty])).rows[0].id;
    await db.query("insert into public.movement_item_values(item_id, unit_price, line_total) values ($1,$2,$3)", [it, price, qty * price]);
    total += qty * price;
  }
  await db.query("insert into public.movement_totals(movement_id, total_value) values ($1,$2)", [m, total]);
  if (cust) await db.query("insert into public.movement_customers(movement_id, customer_name, customer_key) values ($1,$2,lower($2))", [m, cust]);
  return m;
}
for (const d of [5, 15, 30, 45, 60, 80, 100, 120, 150, 200, 250, 300]) await move({ days: d });  // 6 recentes + 6 antigas
// par 1: original e estorno ambos ANTIGOS -> elegíveis (2)
const o1 = await move({ days: 400, reversedAtDays: 399 });
await move({ days: 399, type: "estorno", reverses: o1, cust: null });
// par 2: original antigo, estorno RECENTE -> nenhum dos dois pode ser arquivado
const o2 = await move({ days: 220, reversedAtDays: 3 });
await move({ days: 3, type: "estorno", reverses: o2, cust: null });
await db.query("insert into public.customers(customer_key, customer_name, purchase_count) values ('restaurante do joão','Restaurante do João',13)");
await db.query("insert into public.activity_log(action, description) values ('teste','linha de auditoria')");
const EXPECTED = 8;

const tables = ["movements", "movement_items", "movement_item_values", "movement_totals", "movement_customers", "customers", "products", "product_prices", "activity_log"];
const snapshot = async () => {
  const o = {};
  for (const t of tables) o[t] = Number((await db.query(`select count(*) c from public.${t}`)).rows[0].c);
  o.stock = (await db.query("select md5(coalesce(string_agg(id::text || ':' || coalesce(current_stock::text,'null'), ',' order by id), '')) c from public.products")).rows[0].c;
  return o;
};
const before = await snapshot();

const run = (extra) => {
  const r = spawnSync("node", [path.join(here, "..", "run.mjs")], {
    stdio: "inherit", timeout: 300000, killSignal: "SIGKILL",
    env: { ...process.env, SUPABASE_DB_URL: URL_, ARCHIVE_PASSPHRASE: PASS, ARCHIVE_STORAGE: "local", ARCHIVE_LOCAL_DIR: DIR, ARCHIVE_TRIGGER: "manual", PG_DUMP_MODE: process.env.PG_DUMP_MODE || "docker", ...extra },
  });
  if (r.error || r.signal) throw new Error(`run.mjs não terminou no prazo ou foi interrompido (${r.error?.message || r.signal})`);
  return r;
};
let passed = 0;
const ok = (msg) => { passed++; console.log("  ✔", msg); };

// ---------- 1) execução normal (forçada) ----------
await fs.rm(DIR, { recursive: true, force: true });
console.log("--- cenário 1: arquivamento forçado ---");
let r = run({ ARCHIVE_FORCE: "true" });
assert.equal(r.status, 0, "o arquivamento deveria terminar com sucesso"); ok("arquivamento forçado terminou com sucesso");
const runRow = (await db.query("select * from public.archive_runs order by started_at desc limit 1")).rows[0];
assert.equal(runRow.status, "backup_concluido"); assert.equal(runRow.verified, true); assert.equal(runRow.movements_archived, 0); ok("execução registrada: backup_concluido e verificado");
const names = await fs.readdir(DIR);
assert.ok(names.every((x) => x.endsWith(".enc")), "todo arquivo deve ser criptografado"); ok(`${names.length} arquivos, todos criptografados (.enc)`);
const read = async (suffix) => { const f = names.find((x) => x.endsWith(`__${suffix}.enc`)); assert.ok(f, `faltou ${suffix}`); return decrypt(await fs.readFile(path.join(DIR, f)), PASS); };
const manifest = JSON.parse((await read("manifest.json")).toString("utf8"));
assert.equal(manifest.movimentacoes_elegiveis, EXPECTED); assert.equal(manifest.movement_ids.length, EXPECTED); ok(`${EXPECTED} movimentações elegíveis (antigas, com pares de estorno consistentes)`);
assert.ok(!manifest.movement_ids.includes(o2), "original com estorno recente NÃO pode ser arquivado"); ok("movimentação com estorno recente ficou de fora");
const dump = await read("backup_completo.dump");
assert.equal(dump.subarray(0, 5).toString("latin1"), "PGDMP"); ok("backup (pg_dump) válido");
for (const a of manifest.arquivos) { const d = await read(a.nome); assert.equal(crypto.createHash("sha256").update(d).digest("hex"), a.sha256); }
ok("checksums do manifesto conferem com os arquivos decifrados");
const mv = (await read("tabela_movements.csv")).toString("utf8").trim().split("\r\n");
assert.equal(mv.length - 1, EXPECTED); ok("CSV de movimentações tem as linhas esperadas");
const hist = (await read("historico_movimentacoes.csv")).toString("utf8");
assert.ok(hist.includes("Restaurante do João") && hist.includes("Caranguejo") && hist.includes("Responsável")); assert.equal(hist.trim().split("\r\n").length - 1, EXPECTED * 3); ok("histórico com cliente, mercadoria e responsável (3 itens por movimentação)");
const after = await snapshot();
assert.deepEqual(after, before); assert.equal(manifest.checksum_estoque, before.stock); ok("NADA foi apagado e o estoque está idêntico");

// ---------- 2) falha no armazenamento: nada pode mudar e a falha precisa ser registrada ----------
console.log("\n--- cenário 2: falha no envio ---");
r = run({ ARCHIVE_FORCE: "true", ARCHIVE_LOCAL_FAIL: "1" });
assert.notEqual(r.status, 0);
const failed = (await db.query("select * from public.archive_runs order by started_at desc limit 1")).rows[0];
assert.equal(failed.status, "falhou"); assert.ok(failed.error); assert.deepEqual(await snapshot(), before); ok("falha no envio: execução marcada como 'falhou' e nenhum dado alterado");

// ---------- 3) agendado e abaixo do limite: não faz nada, só registra a checagem ----------
console.log("\n--- cenário 3: abaixo do limite ---");
const runs = Number((await db.query("select count(*) c from public.archive_runs")).rows[0].c);
r = run({ ARCHIVE_TRIGGER: "agendado", ARCHIVE_FORCE: "false" });
assert.equal(r.status, 0); assert.equal(Number((await db.query("select count(*) c from public.archive_runs")).rows[0].c), runs);
const chk = (await db.query("select value from public.app_settings where key = 'archive_last_check'")).rows[0].value;
assert.ok(chk.percent < 80 && chk.at); ok("abaixo do limite: nenhuma execução criada; checagem registrada");

// ---------- 4) teste de restauração (em um segundo banco temporário) ----------
console.log("\n--- cenário 4: teste de restauração do backup ---");
await db.query("drop database if exists restore_test");
await db.query("create database restore_test");
const rt = (dir) => spawnSync("node", [path.join(here, "..", "restore-test.mjs")], {
  stdio: "inherit", timeout: 300000, killSignal: "SIGKILL",
  env: { ...process.env, ARCHIVE_PASSPHRASE: PASS, ARCHIVE_STORAGE: "local", ARCHIVE_LOCAL_DIR: dir, RESTORE_DB_URL: URL_.replace(/\/postgres$/, "/restore_test"),
         SUPABASE_DB_URL: URL_, RECORD_RESULT: "true", PG_DUMP_MODE: process.env.PG_DUMP_MODE || "docker" },
});
let t = rt(DIR);
assert.equal(t.status, 0, "o teste de restauração deveria ser aprovado");
const verified = (await db.query("select value from public.app_settings where key = 'archive_restore_verified_at'")).rows[0]?.value;
assert.ok(verified, "a aprovação deveria ser registrada"); ok("restauração aprovada: tabelas, usuários, estrutura, permissões e estoque idênticos; aprovação registrada");
const lastOk = (await db.query("select value from public.app_settings where key = 'archive_restore_last_result'")).rows[0].value;
assert.equal(lastOk.ok, true);

// ---------- 5) backup adulterado: o teste TEM de falhar e não pode renovar a aprovação ----------
console.log("\n--- cenário 5: arquivo adulterado ---");
const DIR2 = "/tmp/arquivo-e2e-adulterado";
await fs.rm(DIR2, { recursive: true, force: true });
await fs.cp(DIR, DIR2, { recursive: true });
const dumpEnc = (await fs.readdir(DIR2)).find((x) => x.endsWith("__backup_completo.dump.enc"));
const buf = await fs.readFile(path.join(DIR2, dumpEnc)); buf[Math.floor(buf.length / 2)] ^= 0xff;
await fs.writeFile(path.join(DIR2, dumpEnc), buf);
t = rt(DIR2);
assert.notEqual(t.status, 0, "um backup adulterado não pode passar");
const lastBad = (await db.query("select value from public.app_settings where key = 'archive_restore_last_result'")).rows[0].value;
assert.equal(lastBad.ok, false);
const verified2 = (await db.query("select value from public.app_settings where key = 'archive_restore_verified_at'")).rows[0].value;
assert.equal(verified2, verified, "a data de aprovação não pode ser renovada por um teste que falhou");
ok("backup adulterado foi detectado: teste reprovado e aprovação anterior mantida");

console.log(`\nTODOS OS TESTES DE PONTA A PONTA PASSARAM (${passed} verificações)`);
await db.end();
