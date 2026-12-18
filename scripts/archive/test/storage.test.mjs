import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL, ageLabel, explainError, fmtMB, level, pct, reduceFetch } from "../../../lib/storageMetrics.ts";

test("porcentagem = usado / capacidade x 100, na mesma unidade", () => {
  // valores reais lidos do Supabase em 16/12/2026
  assert.equal(pct(29953909, 500 * 1048576), 5.7);                 // soma de todos os bancos vs cota de 500 MB
  assert.equal(pct(29953909 + 128 * 1048576, 2048 * 1048576), 7.6); // banco + WAL vs disco de 2 GB
  assert.equal(pct(262144000, 524288000), 50);
  assert.equal(pct(1, 0), null);                                    // sem capacidade: nunca inventa porcentagem
  assert.equal(pct(-5, 100), null);
});
test("faixas de alerta", () => { assert.deepEqual([level(10), level(60), level(79.9), level(80), level(100)], ["green", "amber", "amber", "red", "red"]); });
test("formatação em MB (binário, como o painel)", () => { assert.equal(fmtMB(29953909).replace(/\s/g, ""), "28,57"); });

test("estado: sucesso substitui tudo; falha sem dado não inventa nada", () => {
  const ok = reduceFetch(INITIAL, { ok: true, data: { x: 1 }, at: 1000 });
  assert.deepEqual([ok.status, ok.stale, ok.error, ok.fetchedAt], ["conectado", false, null, 1000]);
  const falhaInicial = reduceFetch(INITIAL, { ok: false, error: "sem rede" });
  assert.deepEqual([falhaInicial.data, falhaInicial.stale, falhaInicial.status], [null, false, "sem_conexao"]);
});
test("estado: falha depois de um sucesso mantém o dado, marcado como desatualizado", () => {
  const ok = reduceFetch(INITIAL, { ok: true, data: { x: 1 }, at: 1000 });
  const falha = reduceFetch(ok, { ok: false, error: "caiu" });
  assert.deepEqual([falha.data, falha.stale, falha.fetchedAt, falha.error], [{ x: 1 }, true, 1000, "caiu"]);
  const volta = reduceFetch(falha, { ok: true, data: { x: 2 }, at: 2000 });
  assert.deepEqual([volta.data, volta.stale, volta.error, volta.status], [{ x: 2 }, false, null, "conectado"]);
});
test("causas de falha em português claro", () => {
  assert.match(explainError({ message: "TypeError: Failed to fetch" }), /Sem conexão/);
  assert.match(explainError({ message: "JWT expired" }), /sessão expirou/);
  assert.match(explainError({ code: "42501", message: "Apenas gerentes" }), /apenas gerentes/i);
  assert.match(explainError({ code: "57014", message: "canceling statement due to statement timeout" }), /demorou demais/);
  assert.match(explainError({ code: "PGRST202", message: "Could not find the function" }), /ainda não existe/);
  assert.match(explainError({ message: "algo estranho" }), /Falha ao consultar: algo estranho/);
});
test("idade da última consulta", () => {
  assert.equal(ageLabel(1000, 31000), "há 30s"); assert.equal(ageLabel(0, 300000), "há 5 min"); assert.equal(ageLabel(null, 5), "—");
});
