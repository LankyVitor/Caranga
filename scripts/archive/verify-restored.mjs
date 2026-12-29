// Confere um banco JÁ restaurado (por exemplo, o novo projeto do Supabase) contra o manifesto do backup.
// Uso: VERIFY_DB_URL='postgresql://...' node verify-restored.mjs manifest.json
import pg from "pg";
import fs from "node:fs/promises";
import { collectFingerprints, compareFingerprints } from "./lib/fingerprint.mjs";

const [manifestPath] = process.argv.slice(2);
const url = process.env.VERIFY_DB_URL;
if (!manifestPath || !url) { console.error("Uso: VERIFY_DB_URL='postgresql://...' node verify-restored.mjs manifest.json"); process.exit(2); }
const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
if (!manifest.impressoes) { console.error("O manifesto não tem impressões digitais (backup de versão anterior)."); process.exit(2); }
const c = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
await c.connect();
const diffs = compareFingerprints(manifest.impressoes, await collectFingerprints(c));
await c.end();
if (diffs.length) { console.error(`DIFERENÇAS (${diffs.length}):\n- ` + diffs.join("\n- ")); process.exit(1); }
console.log("OK: o banco restaurado é idêntico ao backup (tabelas, usuários, estrutura e permissões).");
