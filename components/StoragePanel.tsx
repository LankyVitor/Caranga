"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, Field, Table, btnP, btnS, cx, inp } from "@/components/ui";
import { INITIAL, PanelState, ageLabel, explainError, fmtMB, level, pct, reduceFetch } from "@/lib/storageMetrics";

const PLANS: Record<string, string> = { free: "Gratuito (Free)", pro: "Pro", team: "Team", enterprise: "Enterprise", outro: "Outro" };
const barColor = (l: string) => (l === "red" ? "bg-rose-500" : l === "amber" ? "bg-amber-500" : "bg-emerald-500");
const fmtTime = (ts: number) => new Date(ts).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });

function Meter({ title, used, total, extra }: { title: string; used: number; total: number; extra?: string }) {
  const p = pct(used, total) ?? 0;
  const l = level(p);
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-500">{title}</div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span><b className="text-xl">{p.toLocaleString("pt-BR")}%</b> usado</span>
        <span className="text-slate-600">{fmtMB(used)} MB de {fmtMB(total)} MB</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className={cx("h-3 rounded-full", barColor(l))} style={{ width: `${Math.max(2, Math.min(100, p))}%` }} /></div>
      <div className="mt-1 flex justify-between text-xs text-slate-500"><span>Disponível: <b>{fmtMB(Math.max(0, total - used))} MB</b></span>{extra && <span>{extra}</span>}</div>
    </div>
  );
}

// refreshSignal: aumente o número para forçar nova consulta (ex.: depois de um arquivamento).
export default function StoragePanel({ refreshSignal = 0, threshold }: { refreshSignal?: number; threshold?: number }) {
  const { isManager } = useAuth();
  const [st, setSt] = useState<PanelState>(INITIAL);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [cfg, setCfg] = useState<any>(null);
  const [cfgMsg, setCfgMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  const [verify, setVerify] = useState<any>(null);
  const inflight = useRef(false);

  const refresh = useCallback(async () => {
    if (inflight.current) return;           // nunca duas consultas ao mesmo tempo
    inflight.current = true; setBusy(true);
    try {
      const { data, error } = await supabase.rpc("storage_metrics");
      setSt((prev) => reduceFetch(prev, error ? { ok: false, error: explainError(error) } : { ok: true, data, at: Date.now() }));
    } catch (e) {
      setSt((prev) => reduceFetch(prev, { ok: false, error: explainError(e) }));
    }
    inflight.current = false; setBusy(false);
  }, []);

  useEffect(() => { if (!isManager) return; refresh(); }, [isManager, refresh, refreshSignal]);
  useEffect(() => {   // atualização automática a cada 5 minutos, só com a página visível
    if (!isManager) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 300000);
    return () => clearInterval(id);
  }, [isManager, refresh]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);

  async function saveCfg(e: React.FormEvent) {
    e.preventDefault(); setCfgMsg(null);
    const { error } = await supabase.rpc("set_storage_config", { p_plan: cfg.plan, p_quota_mb: parseInt(cfg.quota), p_disk_mb: parseInt(cfg.disk) });
    if (error) { setCfgMsg({ k: "err", m: error.message }); return; }
    setCfg(null); setCfgMsg({ k: "ok", m: "Capacidade atualizada." }); refresh();
  }
  async function verifyPlan() {
    setVerify({ busy: true });
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/storage/plan", { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` }, cache: "no-store" });
      setVerify(await r.json());
    } catch { setVerify({ error: "Falha de conexão ao verificar o plano." }); }
  }

  if (!isManager) return null;
  const m = st.data;

  return (
    <Card title="Armazenamento do Supabase (dados reais)"
      action={<div className="flex items-center gap-2">
        <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-medium", st.status === "conectado" ? "bg-emerald-100 text-emerald-700" : st.status === "sem_conexao" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>
          {st.status === "conectado" ? "Conectado ao Supabase" : st.status === "sem_conexao" ? "Sem conexão" : "Consultando..."}
        </span>
        <button className={btnS} onClick={refresh} disabled={busy}>{busy ? "Atualizando..." : "Atualizar agora"}</button>
      </div>}>
      {st.error && (
        <div className="mb-4 space-y-2">
          <Alert kind={m ? "warn" : "err"}>
            <b>Não foi possível consultar o armazenamento.</b> {st.error}
            {m && <> Os valores abaixo estão <b>desatualizados</b> (última consulta bem-sucedida em {fmtTime(st.fetchedAt as number)}).</>}
          </Alert>
          <button className={btnP} onClick={refresh} disabled={busy}>Tentar novamente</button>
        </div>
      )}

      {!m ? (!st.error && <p className="text-sm text-slate-400">Consultando o Supabase...</p>) : (
        <div className="space-y-5">
          <p className="text-xs text-slate-500">
            Última consulta bem-sucedida: <b>{fmtTime(st.fetchedAt as number)}</b> ({ageLabel(st.fetchedAt, now)}) · atualização automática a cada 5 minutos com a página aberta · Postgres {m.postgres_version}
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            <Meter title={`Cota do banco de dados — plano ${PLANS[m.plan] || m.plan}`} used={Number(m.db_total_bytes)} total={Number(m.quota_bytes)}
              extra={threshold ? `Arquivamento aos ${threshold}%` : undefined} />
            <Meter title="Disco (estimativa: bancos + WAL)" used={Number(m.disk_estimated_bytes)} total={Number(m.disk_bytes)} extra="Somente leitura a 95% do disco" />
          </div>
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <b>Como ler:</b> a porcentagem é <i>usado ÷ capacidade × 100</i>, tudo em bytes. O <b>tamanho do banco</b> é a soma de todos os bancos do servidor ({(m.databases || []).map((d: any) => `${d.name} ${fmtMB(d.bytes)} MB`).join(" + ")}), a mesma conta do painel do Supabase (que atualiza uma vez por dia). O <b>disco</b> também inclui o log de transações (WAL, {m.wal_bytes == null ? "indisponível" : `${fmtMB(m.wal_bytes)} MB`}) e é uma estimativa: não inclui arquivos internos do sistema. Arquivos do Supabase Storage são outra coisa: {m.storage_objects ? `${m.storage_objects.count} arquivo(s), ${fmtMB(m.storage_objects.bytes)} MB (o aplicativo não usa)` : "indisponível"}.
          </p>

          <div className="grid gap-3 text-sm sm:grid-cols-5">
            {[["Movimentações armazenadas", m.counts?.movements], ["Itens de movimentação", m.counts?.movement_items], ["Registros de auditoria", m.counts?.activity_log], ["Mercadorias", m.counts?.products], ["Clientes", m.counts?.customers]].map(([l, v]: any) => (
              <div key={l} className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold">{Number(v ?? 0).toLocaleString("pt-BR")}</div></div>
            ))}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-600">Consumo por tabela (tabela + índices)</h3>
            <Table head={["Tabela", "Tamanho", "% do banco", "Linhas (aprox.)", "Linhas mortas"]}>
              {(m.tables || []).slice(0, 12).map((t: any) => (
                <tr key={t.name}>
                  <td className="px-3 py-2 font-mono text-xs">{t.name}</td>
                  <td className="px-3 py-2">{(Number(t.bytes) / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} kB</td>
                  <td className="px-3 py-2">{(pct(Number(t.bytes), Number(m.db_total_bytes)) ?? 0).toLocaleString("pt-BR")}%</td>
                  <td className="px-3 py-2">{Number(t.rows).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-2 text-slate-500">{Number(t.dead).toLocaleString("pt-BR")}</td>
                </tr>
              ))}
            </Table>
          </div>

          <div className="border-t border-slate-100 pt-3">
            {!cfg ? (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span>Capacidade usada nos cálculos (informada por um gerente): <b>{PLANS[m.plan] || m.plan}</b>, cota {fmtMB(m.quota_bytes)} MB, disco {fmtMB(m.disk_bytes)} MB.</span>
                <button className="text-brand-orange-text underline" onClick={() => setCfg({ plan: m.plan, quota: String(Math.round(m.quota_bytes / 1048576)), disk: String(Math.round(m.disk_bytes / 1048576)) })}>Alterar</button>
                <button className="text-brand-orange-text underline" onClick={verifyPlan}>Verificar o plano no Supabase</button>
              </div>
            ) : (
              <form onSubmit={saveCfg} className="grid gap-3 sm:grid-cols-4">
                <Field label="Plano"><select className={inp} value={cfg.plan} onChange={(e) => setCfg({ ...cfg, plan: e.target.value })}>{Object.entries(PLANS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Cota do banco (MB)"><input className={inp} inputMode="numeric" value={cfg.quota} onChange={(e) => setCfg({ ...cfg, quota: e.target.value.replace(/\D/g, "") })} /></Field>
                <Field label="Disco (MB)"><input className={inp} inputMode="numeric" value={cfg.disk} onChange={(e) => setCfg({ ...cfg, disk: e.target.value.replace(/\D/g, "") })} /></Field>
                <div className="flex items-end gap-2"><button className={btnP}>Salvar</button><button type="button" className={btnS} onClick={() => setCfg(null)}>Cancelar</button></div>
              </form>
            )}
            {cfgMsg && <div className="mt-2"><Alert kind={cfgMsg.k}>{cfgMsg.m}</Alert></div>}
            {verify && !verify.busy && (
              <div className="mt-2">
                {verify.configured === false ? <Alert kind="warn">A verificação automática do plano não está configurada (faltam SUPABASE_ACCESS_TOKEN e SUPABASE_ORG_SLUG na Vercel). Confira o plano em supabase.com/dashboard → sua organização → Billing.</Alert>
                  : verify.error ? <Alert>{verify.error}</Alert>
                  : <Alert kind={verify.plan === m.plan ? "ok" : "warn"}>Plano verificado no Supabase: <b>{verify.plan}</b>.{verify.plan !== m.plan && " Ele difere do plano informado acima: ajuste a capacidade."}</Alert>}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
