// TESTE DE RESTAURAÇÃO — baixa o backup mais recente, decifra, confere cada arquivo, restaura em um PostgreSQL TEMPORÁRIO
// e prova que os dados voltaram idênticos (contagem e hash de cada tabela, usuários, estrutura, permissões, estoque).
// Nunca grava dados no banco de produção; apenas registra o resultado em app_settings.
import pg from "pg";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { decrypt } from "./lib/crypto.mjs";
import { makeDrive } from "./lib/drive.mjs";
import { collectFingerprints, compareFingerprints } from "./lib/fingerprint.mjs";

const env = process.env;
const must = (k) => { if (!env[k]) throw new Error(`Variável obrigatória ausente: ${k}`); return env[k]; };
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const ssl = (url) => (/localhost|127\.0\.0\.1/.test(url) || env.PGSSL === "disable" ? false : { rejectUnauthorized: false });
const NAME = /^arquivo_(\d{4}-\d{2}-\d{2}-\d{2}-\d{2})_([0-9a-f]{8})__(.+)\.enc$/;
const ROLES = ["anon", "authenticated", "service_role", "authenticator", "supabase_auth_admin", "supabase_admin", "dashboard_user", "pgbouncer", "supabase_storage_admin", "supabase_read_only_user"];
// Erros do pg_restore tolerados (não afetam dados); qualquer outro derruba o teste.
// Obs.: se um GRANT falhar por papel inexistente, a impressão digital das permissões acusa a diferença.
const TOLERATED = [/schema "public" already exists/i, /role ".*" does not exist/i, /extension ".*" (is not available|does not exist)/i, /could not open extension control file/i, /must be owner of/i];

class NoBackup extends Error {}

async function source() {
  if (env.ARCHIVE_STORAGE === "local") {
    const dir = env.ARCHIVE_LOCAL_DIR || "/tmp/arquivo-local";
    return { list: async () => (await fs.readdir(dir)).map((n) => ({ name: n, id: path.join(dir, n) })), get: (f) => fs.readFile(f.id) };
  }
  for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"]) must(k);
  let folder = env.DRIVE_FOLDER_ID;
  if (!folder) {
    const a = new pg.Client({ connectionString: must("SUPABASE_DB_URL"), ssl: ssl(env.SUPABASE_DB_URL) });
    await a.connect();
    folder = (await a.query("select value from public.app_settings where key = 'drive_folder_id'")).rows[0]?.value;
    await a.end();
  }
  if (!folder) throw new NoBackup("Ainda não existe pasta de arquivamento no Drive");
  const drive = makeDrive({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, refreshToken: env.GOOGLE_REFRESH_TOKEN });
  return { list: () => drive.list(folder), get: (f) => drive.download(f.id) };
}

function pgRestore(restoreUrl, dumpPath) {
  const u = new URL(restoreUrl);
  // Mantém as permissões (sem --no-privileges): fazem parte da segurança do sistema.
  const args = ["-h", u.hostname, "-p", u.port || "5432", "-U", decodeURIComponent(u.username), "-d", u.pathname.slice(1) || "postgres", "--no-owner"];
  const dir = path.dirname(dumpPath), file = path.basename(dumpPath);
  const [cmd, full] = env.PG_DUMP_MODE === "docker"
    ? ["docker", ["run", "--rm", "--network", "host", "-v", `${dir}:/in:ro`, "-e", "PGPASSWORD", "postgres:17", "pg_restore", ...args, `/in/${file}`]]
    : ["pg_restore", [...args, dumpPath]];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, full, { env: { ...env, PGPASSWORD: decodeURIComponent(u.password) } });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("pg_restore excedeu 15 minutos")); }, 900000);
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); resolve({ code, err }); });
  });
}

async function record(ok, detail) {
  if (env.RECORD_RESULT !== "true") return;
  const a = new pg.Client({ connectionString: must("SUPABASE_DB_URL"), ssl: ssl(env.SUPABASE_DB_URL) });
  await a.connect();
  try {
    const now = new Date().toISOString();
    await a.query(`insert into public.app_settings(key, value) values ('archive_restore_last_result', $1::jsonb)
                   on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify({ ok, at: now, ...detail })]);
    if (ok) await a.query(`insert into public.app_settings(key, value) values ('archive_restore_verified_at', to_jsonb($1::text))
                            on conflict (key) do update set value = excluded.value, updated_at = now()`, [now]);
  } finally { await a.end(); }
}

async function main() {
  const pass = must("ARCHIVE_PASSPHRASE");
  const restoreUrl = env.RESTORE_DB_URL || "postgres://postgres:postgres@localhost:5432/postgres";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(restoreUrl).hostname)) throw new Error("Recusado: a restauração de teste só pode ser feita em um banco local/temporário");
  const checks = [];
  const pass_ = (m) => { checks.push(m); console.log("  ✔", m); };

  // 1) localizar o backup mais recente
  const src = await source();
  const files = (await src.list()).map((f) => ({ ...f, m: NAME.exec(f.name) })).filter((f) => f.m);
  if (!files.length) throw new NoBackup("Nenhum backup encontrado ainda");
  const sets = new Map();
  for (const f of files) { const k = `${f.m[1]}_${f.m[2]}`; (sets.get(k) || sets.set(k, []).get(k)).push(f); }
  const key = [...sets.keys()].sort().pop();
  const set = sets.get(key);
  const byName = Object.fromEntries(set.map((f) => [f.m[3], f]));
  if (!byName["manifest.json"] || !byName["backup_completo.dump"]) throw new Error(`Conjunto ${key} incompleto (faltam manifest.json ou backup_completo.dump)`);
  log(`Testando o backup ${key} (${set.length} arquivos)`);

  // 2) decifrar e conferir TODOS os arquivos contra o manifesto
  const manifest = JSON.parse(decrypt(await src.get(byName["manifest.json"]), pass).toString("utf8"));
  if (!manifest.impressoes) throw new Error("Este backup é de uma versão anterior e não traz as impressões digitais. Gere um novo backup (Arquivar agora) e repita o teste.");
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "restore-"));
  const plain = {};
  for (const a of manifest.arquivos) {
    const f = byName[a.nome];
    if (!f) throw new Error(`Arquivo do manifesto ausente: ${a.nome}`);
    const d = decrypt(await src.get(f), pass);
    if (d.length !== a.bytes || sha256(d) !== a.sha256) throw new Error(`Integridade falhou em ${a.nome} (tamanho ou checksum não conferem)`);
    plain[a.nome] = d;
  }
  pass_(`${manifest.arquivos.length} arquivos decifrados e conferidos contra o manifesto (checksum SHA-256)`);
  const mov = plain["tabela_movements.csv"].toString("utf8").trim().split("\r\n").length - 1;
  if (mov !== manifest.movimentacoes_elegiveis || manifest.movement_ids.length !== mov) throw new Error("O CSV de movimentações não bate com o manifesto");
  pass_(`CSV de movimentações bate com o manifesto (${mov} movimentações)`);

  // 3) restaurar em banco temporário
  const dumpPath = path.join(tmp, "backup_completo.dump");
  await fs.writeFile(dumpPath, plain["backup_completo.dump"]);
  const t = new pg.Client({ connectionString: restoreUrl, ssl: false });
  await t.connect();
  await t.query("drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists extensions cascade; create schema public; create schema extensions;");
  for (const r of ROLES) await t.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${r}') then create role ${r} nologin; end if; end $$`);
  log("restaurando o backup no banco temporário");
  const res = await pgRestore(restoreUrl, dumpPath);
  const errors = res.err.split("\n").filter((l) => /^pg_restore: error:/.test(l));
  const bad = errors.filter((l) => !TOLERATED.some((re) => re.test(l)));
  if (bad.length) throw new Error(`pg_restore apresentou ${bad.length} erro(s) não tolerado(s):\n${bad.slice(0, 5).join("\n")}`);
  pass_(`pg_restore concluído (${errors.length} aviso(s) tolerado(s) sem relação com os dados)`);

  // 4) provar que ficou idêntico
  const got = await collectFingerprints(t);
  const diffs = compareFingerprints(manifest.impressoes, got);
  if (diffs.length) throw new Error(`Os dados restaurados diferem do backup:\n${diffs.slice(0, 10).join("\n")}`);
  const nTab = Object.keys(manifest.impressoes.tabelas).length;
  const totalRows = Object.values(manifest.impressoes.tabelas).reduce((s, x) => s + x.linhas, 0);
  pass_(`${nTab} tabelas idênticas ao backup (linhas e hash do conteúdo): ${totalRows} linhas, ${got.auth_users.linhas} usuário(s)`);
  pass_("estrutura e permissões de acesso idênticas (funções, políticas de segurança, gatilhos, índices, RLS, GRANT/REVOKE)");
  const stock = (await t.query("select md5(coalesce(string_agg(id::text || ':' || coalesce(current_stock::text, 'null'), ',' order by id), '')) as c from public.products")).rows[0].c;
  if (stock !== manifest.checksum_estoque) throw new Error("O estoque restaurado difere do estoque no momento do backup");
  pass_("saldos de estoque idênticos ao momento do backup");
  const have = Number((await t.query("select count(*) c from public.movements where id = any($1)", [manifest.movement_ids])).rows[0].c);
  if (have !== manifest.movement_ids.length) throw new Error("Há movimentações do manifesto que não existem no banco restaurado");
  pass_("todas as movimentações a arquivar existem no banco restaurado");
  await t.end();
  await fs.rm(tmp, { recursive: true, force: true });

  await record(true, { backup: key, tabelas: nTab, linhas: totalRows, verificacoes: checks.length });
  if (env.GITHUB_STEP_SUMMARY) await fs.appendFile(env.GITHUB_STEP_SUMMARY, `## Teste de restauração aprovado\n\nBackup \`${key}\`: ${nTab} tabelas, ${totalRows} linhas, ${got.auth_users.linhas} usuário(s).\n\n${checks.map((c) => `- ${c}`).join("\n")}\n`);
  console.log(`\nTESTE DE RESTAURAÇÃO APROVADO (${checks.length} verificações)`);
}

main().catch(async (e) => {
  if (e instanceof NoBackup && env.GITHUB_EVENT_NAME === "schedule") { console.log(`Aviso: ${e.message}. Nada a testar nesta execução agendada.`); return; }
  console.error("TESTE DE RESTAURAÇÃO FALHOU:", e.message);
  await record(false, { erro: String(e.message).slice(0, 1500) }).catch((x) => console.error("(não foi possível registrar o resultado:", x.message, ")"));
  if (env.GITHUB_STEP_SUMMARY) await fs.appendFile(env.GITHUB_STEP_SUMMARY, `## Teste de restauração FALHOU\n\n\`\`\`\n${e.message}\n\`\`\`\n`).catch(() => {});
  process.exit(1);
});
