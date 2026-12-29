// Arquivamento do Caranguejo do Messias — ETAPA A: monitora, faz backup + CSV, criptografa, envia e VERIFICA.
// Esta versão NÃO apaga nada do banco (a exclusão só será implementada/liberada na Etapa D).
import pg from "pg";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { encrypt } from "./lib/crypto.mjs";
import { toCSV } from "./lib/csv.mjs";
import { makeStorage, md5 } from "./lib/storage.mjs";
import { collectFingerprints } from "./lib/fingerprint.mjs";

const env = process.env;
const must = (k) => { if (!env[k]) throw new Error(`Variável obrigatória ausente: ${k}`); return env[k]; };
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const TRIGGER = env.ARCHIVE_TRIGGER === "manual" ? "manual" : "agendado";
const FORCE = env.ARCHIVE_FORCE === "true";
const ssl = (url) => (/localhost|127\.0\.0\.1/.test(url) || env.PGSSL === "disable" ? false : { rejectUnauthorized: false });

function pgDump(dbUrl, snapshotId) {
  const u = new URL(dbUrl);
  const args = ["-h", u.hostname, "-p", u.port || "5432", "-U", decodeURIComponent(u.username), "-d", u.pathname.slice(1) || "postgres",
    "--schema=public", "--schema=auth", "--no-owner", "-Fc", `--snapshot=${snapshotId}`];
  const [cmd, full] = env.PG_DUMP_MODE === "docker"
    ? ["docker", ["run", "--rm", "--network", "host", "-e", "PGPASSWORD", "-e", "PGSSLMODE", "postgres:17", "pg_dump", ...args]]
    : ["pg_dump", args];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, full, { env: { ...env, PGPASSWORD: decodeURIComponent(u.password), PGSSLMODE: ssl(dbUrl) ? "require" : "disable" } });
    const out = []; let err = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("pg_dump excedeu 10 minutos e foi interrompido")); }, 600000);
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`pg_dump falhou (código ${code}): ${err.slice(0, 600)}`));
    });
  });
}

const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const csvOf = (res) => toCSV(res.rows, res.fields.map((f) => f.name));

async function main() {
  const dbUrl = must("SUPABASE_DB_URL");
  const passphrase = must("ARCHIVE_PASSPHRASE");
  const storage = makeStorage(env);
  const admin = new pg.Client({ connectionString: dbUrl, ssl: ssl(dbUrl) });
  await admin.connect();
  const lock = await admin.query("select pg_try_advisory_lock(727001) as ok");
  if (!lock.rows[0].ok) { console.log("Já existe um arquivamento em andamento. Encerrando sem fazer nada."); await admin.end(); return; }

  let runId = null;
  let snap = null;
  try {
    const st = Object.fromEntries((await admin.query("select key, value from public.app_settings where key like 'archive\\_%' or key like 'storage\\_%' or key = 'drive_folder_id'")).rows.map((r) => [r.key, r.value]));
    const threshold = Number(st.archive_threshold_percent ?? 80);
    const retention = Number(st.archive_retention_days ?? 90);
    const includeAudit = st.archive_include_audit === true;

    const quotaMb = Number(st.storage_quota_mb);
    if (!(quotaMb > 0)) throw new Error("Capacidade do plano não configurada (storage_quota_mb em app_settings)");
    const LIMIT_BYTES = quotaMb * 1048576;
    const measure = async () => Number((await admin.query("select coalesce(sum(pg_database_size(datname)), 0) as b from pg_database")).rows[0].b);   // mesma conta do painel do Supabase
    const bytes = await measure();
    const pct = Math.round((bytes / LIMIT_BYTES) * 1000) / 10;
    await admin.query(
      `insert into public.app_settings(key, value) values ('archive_last_check', $1::jsonb)
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [JSON.stringify({ at: new Date().toISOString(), percent: pct, bytes })],
    );
    console.log(`Banco: ${(bytes / 1048576).toFixed(1)} MB de ${(LIMIT_BYTES / 1048576).toFixed(0)} MB (${pct}%). Limite para arquivar: ${threshold}%.`);
    if (!FORCE && TRIGGER === "agendado" && pct < threshold) { console.log("Abaixo do limite. Nada a fazer."); return; }

    runId = (await admin.query(
      `insert into public.archive_runs(trigger, mode, cutoff, threshold_percent, usage_percent_before, db_bytes_before, github_run_url)
       values ($1, 'somente_backup', now() - make_interval(days => $2), $3, $4, $5, $6) returning id`,
      [TRIGGER, retention, threshold, pct, bytes, env.ARCHIVE_RUN_URL || null],
    )).rows[0].id;
    if (st.archive_delete_enabled === true) console.log("Aviso: a exclusão automática ainda não existe nesta versão (Etapa D). Executando somente backup.");

    // Tudo abaixo lê do MESMO instante do banco (snapshot); o pg_dump usa o mesmo snapshot.
    snap = new pg.Client({ connectionString: dbUrl, ssl: ssl(dbUrl) });
    await snap.connect();
    await snap.query("begin isolation level repeatable read read only");
    log("lendo os dados do mesmo instante (snapshot)");
    const snapshotId = (await snap.query("select pg_export_snapshot() as s")).rows[0].s;
    const cutoff = (await snap.query("select now() - make_interval(days => $1) as c", [retention])).rows[0].c;

    const ids = (await snap.query(
      `with base as (select id from public.movements where created_at < $1)
       select m.id from public.movements m
        where m.created_at < $1
          and (m.reverses_id is null or m.reverses_id in (select id from base))
          and (m.reversed_at is null or exists (select 1 from public.movements r where r.reverses_id = m.id and r.created_at < $1))
        order by m.seq`, [cutoff])).rows.map((r) => r.id);

    const files = [];
    const counts = {};
    const add = (name, data, rows) => { files.push({ name, data: Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8") }); if (rows !== undefined) counts[name] = rows; };
    const tbl = async (name, sql, params = []) => { const r = await snap.query(sql, params); add(`tabela_${name}.csv`, csvOf(r), r.rowCount); return r; };

    await tbl("movements", "select * from public.movements where id = any($1) order by seq", [ids]);
    await tbl("movement_items", "select * from public.movement_items where movement_id = any($1) order by movement_id, id", [ids]);
    await tbl("movement_item_values", "select v.* from public.movement_item_values v join public.movement_items i on i.id = v.item_id where i.movement_id = any($1)", [ids]);
    await tbl("movement_totals", "select * from public.movement_totals where movement_id = any($1)", [ids]);
    await tbl("movement_customers", "select * from public.movement_customers where movement_id = any($1)", [ids]);
    await tbl("adjustment_items", "select a.* from public.adjustment_items a join public.movement_items i on i.id = a.item_id where i.movement_id = any($1)", [ids]);
    await tbl("movement_item_lots", "select l.* from public.movement_item_lots l join public.movement_items i on i.id = l.item_id where i.movement_id = any($1)", [ids]);
    await tbl("inventory_counts", "select * from public.inventory_counts where status <> 'aberta' and coalesce(finished_at, started_at) < $1", [cutoff]);
    await tbl("inventory_count_items", "select i.* from public.inventory_count_items i join public.inventory_counts c on c.id = i.count_id where c.status <> 'aberta' and coalesce(c.finished_at, c.started_at) < $1", [cutoff]);
    if (includeAudit) await tbl("activity_log", "select * from public.activity_log where created_at < $1 order by id", [cutoff]);
    // Referências (completas, só para contexto na leitura/restauração)
    await tbl("ref_products", "select * from public.products order by code");
    await tbl("ref_product_prices", "select * from public.product_prices");
    await tbl("ref_product_lots", "select * from public.product_lots");
    await tbl("ref_customers", "select * from public.customers order by customer_name");
    await tbl("ref_profiles", "select id, full_name, role, status, can_register_exits, created_at from public.profiles order by created_at");

    const hist = await snap.query(
      `select m.seq as "Nº", m.id as "Identificador", m.created_at as "Data", m.type as "Tipo", pr.full_name as "Responsável",
              mc.customer_name as "Cliente", p.code as "Código", p.name as "Mercadoria", i.quantity as "Quantidade", p.unit as "Unidade",
              v.unit_price as "Preço unitário", v.line_total as "Valor do item", t.total_value as "Valor total da operação",
              m.command as "Comando", m.notes as "Observações", m.reversed_at as "Estornada em", m.reverses_id as "Estorno da movimentação"
         from public.movements m
         join public.movement_items i on i.movement_id = m.id
         join public.products p on p.id = i.product_id
         left join public.profiles pr on pr.id = m.user_id
         left join public.movement_customers mc on mc.movement_id = m.id
         left join public.movement_item_values v on v.item_id = i.id
         left join public.movement_totals t on t.movement_id = m.id
        where m.id = any($1) order by m.seq, p.code`, [ids]);
    add("historico_movimentacoes.csv", csvOf(hist), hist.rowCount);

    const stockChecksum = (await snap.query("select md5(coalesce(string_agg(id::text || ':' || coalesce(current_stock::text, 'null'), ',' order by id), '')) as c from public.products")).rows[0].c;

    log("pg_dump iniciado");
    snap._inTx = true;
    const impressoes = await collectFingerprints(snap);   // para provar, na restauração, que os dados voltaram idênticos
    const dump = await pgDump(dbUrl, snapshotId);
    log(`pg_dump concluído (${dump.length} bytes)`);
    if (dump.length < 1000 || dump.subarray(0, 5).toString("latin1") !== "PGDMP") throw new Error("O backup (pg_dump) saiu vazio ou inválido");
    add("backup_completo.dump", dump);

    const manifest = {
      versao: 1, run_id: runId, criado_em: new Date().toISOString(), corte: cutoff, retencao_dias: retention,
      movimentacoes_elegiveis: ids.length, movement_ids: ids, linhas_por_arquivo: counts, checksum_estoque: stockChecksum, impressoes,
      arquivos: files.map((f) => ({ nome: f.name, bytes: f.data.length, sha256: sha256(f.data) })),
    };
    add("manifest.json", JSON.stringify(manifest, null, 2));

    // Criptografa, envia e VERIFICA (tamanho e checksum devolvidos pelo armazenamento).
    log("enviando e verificando os arquivos");
    const folderId = await storage.ensureFolder(st.drive_folder_id);
    if (storage.kind === "drive" && folderId !== st.drive_folder_id) {
      await admin.query(`insert into public.app_settings(key, value) values ('drive_folder_id', to_jsonb($1::text)) on conflict (key) do update set value = excluded.value, updated_at = now()`, [folderId]);
    }
    const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
    const uploaded = [];
    for (const f of files) {
      const enc = encrypt(f.data, passphrase);
      const name = `arquivo_${stamp}_${runId.slice(0, 8)}__${f.name}.enc`;
      const up = await storage.upload(folderId, name, enc);
      if (up.size !== enc.length || up.md5 !== md5(enc)) throw new Error(`Verificação falhou para ${name}: tamanho/checksum não conferem`);
      uploaded.push({ name, id: up.id, bytes: enc.length, md5: up.md5, plain_sha256: sha256(f.data), plain_bytes: f.data.length });
      console.log(`  enviado e verificado: ${name} (${enc.length} bytes)`);
    }
    await snap.query("rollback");

    const afterBytes = await measure();   // consulta o consumo real de novo ao final
    await admin.query(
      `update public.archive_runs set status = 'backup_concluido', finished_at = now(), verified = true, db_bytes_after = $4,
              movements_archived = 0, rows_by_table = $2::jsonb, files = $3::jsonb where id = $1`,
      [runId, JSON.stringify({ ...counts, movimentacoes_elegiveis: ids.length }), JSON.stringify(uploaded), afterBytes],
    );
    console.log(`Concluído: backup e CSV verificados (${uploaded.length} arquivos). Nenhum registro foi apagado.`);
  } catch (e) {
    if (snap) await snap.query("rollback").catch(() => {});
    if (runId) await admin.query("update public.archive_runs set status = 'falhou', finished_at = now(), error = $2 where id = $1", [runId, String(e.message).slice(0, 2000)]).catch(() => {});
    throw e;
  } finally {
    if (snap) await snap.end().catch(() => {});
    await admin.query("select pg_advisory_unlock(727001)").catch(() => {});
    await admin.end().catch(() => {});
  }
}

main().catch((e) => { console.error("FALHA NO ARQUIVAMENTO:", e.message); process.exit(1); });
