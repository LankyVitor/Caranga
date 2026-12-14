"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, Table, btnP, btnS, cx, inp } from "@/components/ui";
import { decryptArchive } from "@/lib/archiveCrypto";
import { fmtDate } from "@/lib/util";

const mb = (b: number) => (b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const STATUS: Record<string, [string, string]> = {
  executando: ["blue", "Em andamento"], backup_concluido: ["green", "Backup concluído"], concluido: ["green", "Concluído"], falhou: ["red", "Falhou"],
};

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token || ""}` };
}

export default function Armazenamento() {
  const { isManager } = useAuth();
  const [usage, setUsage] = useState<any>(null);
  const [runs, setRuns] = useState<any[] | null>(null);
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [form, setForm] = useState<any>(null);
  const [files, setFiles] = useState<any>(null);
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    const [u, r, s] = await Promise.all([
      supabase.rpc("database_usage"),
      supabase.from("archive_runs").select("*").order("started_at", { ascending: false }).limit(50),
      supabase.from("app_settings").select("key,value").or("key.like.archive\\_%,key.eq.drive_folder_id"),
    ]);
    setUsage(u.data || null);
    setRuns(r.data || []);
    const st: Record<string, any> = {};
    (s.data || []).forEach((x: any) => (st[x.key] = x.value));
    setSettings(st);
    setForm((f: any) => f || { threshold: String(st.archive_threshold_percent ?? 80), retention: String(st.archive_retention_days ?? 90), audit: st.archive_include_audit === true, del: st.archive_delete_enabled === true });
  }, []);
  const loadFiles = useCallback(async () => {
    try {
      const r = await fetch("/api/archive/files", { headers: await authHeader(), cache: "no-store" });
      setFiles(await r.json());
    } catch { setFiles({ configured: true, files: [], error: "Não foi possível consultar o Google Drive." }); }
  }, []);
  useEffect(() => { if (isManager) { load(); loadFiles(); } }, [isManager, load, loadFiles]);
  const running = (runs || []).some((x) => x.status === "executando");
  useEffect(() => { if (!running) return; const id = setInterval(() => { load(); }, 20000); return () => clearInterval(id); }, [running, load]);

  if (!isManager) return <Alert>Área exclusiva para gerentes.</Alert>;
  if (!runs || !form) return <div className="flex justify-center py-20"><Spinner /></div>;

  const pct = Number(usage?.percent ?? 0);
  const level = pct >= 80 ? "red" : pct >= 60 ? "amber" : "green";
  const bar = level === "red" ? "bg-rose-500" : level === "amber" ? "bg-amber-500" : "bg-emerald-500";
  const last = runs.find((x) => x.status === "backup_concluido" || x.status === "concluido");
  const lastCheck = settings.archive_last_check;
  const archived = runs.reduce((s, x) => s + (x.movements_archived || 0), 0);
  const restoreOk = settings.archive_restore_verified_at && settings.archive_restore_verified_at !== "null" ? settings.archive_restore_verified_at : null;

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc("set_archive_settings", {
      p_threshold: Number(form.threshold.replace(",", ".")), p_retention: parseInt(form.retention), p_delete_enabled: form.del, p_include_audit: form.audit,
    });
    if (error) { setMsg({ k: "err", m: error.message }); return; }
    setMsg({ k: "ok", m: "Configurações salvas." });
    setForm(null); load();
  }
  async function runNow() {
    if (!confirm("Iniciar o arquivamento agora?\n\nSerá feito o backup completo e o CSV do histórico, criptografados e enviados ao Google Drive. Nesta versão NENHUM dado é apagado do banco.")) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/archive/run", { method: "POST", headers: { ...(await authHeader()), "Content-Type": "application/json" }, body: JSON.stringify({ force: true }) });
      const j = await r.json();
      if (!r.ok) setMsg({ k: "err", m: j.error || "Não foi possível iniciar." });
      else { setMsg({ k: "ok", m: "Arquivamento solicitado. Ele leva alguns minutos; o andamento aparece abaixo." }); setTimeout(load, 8000); }
    } catch { setMsg({ k: "err", m: "Falha de conexão ao solicitar o arquivamento." }); }
    setBusy(false);
  }
  async function download() {
    if (!dl || dl.pass.length < 12) { setDl({ ...dl, err: "Digite a frase-senha completa." }); return; }
    setDl({ ...dl, busy: true, err: null, progress: 0 });
    try {
      const parts: Uint8Array[] = []; let start = 0, total = 1;
      while (start < total) {
        const r = await fetch(`/api/archive/download?id=${dl.file.id}&start=${start}`, { headers: await authHeader(), cache: "no-store" });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Falha ao baixar o arquivo do Drive");
        total = Number(r.headers.get("X-Total-Size"));
        const chunk = new Uint8Array(await r.arrayBuffer());
        parts.push(chunk); start += chunk.length;
        setDl((d: any) => ({ ...d, progress: Math.round((start / total) * 100) }));
      }
      const all = new Uint8Array(start); let o = 0; parts.forEach((p) => { all.set(p, o); o += p.length; });
      const plain = await decryptArchive(all.buffer, dl.pass);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([plain.buffer as ArrayBuffer]));
      a.download = dl.file.name.replace(/\.enc$/, "");
      a.click(); URL.revokeObjectURL(a.href);
      setDl(null); setMsg({ k: "ok", m: `Arquivo ${a.download} baixado e decifrado.` });
    } catch (e: any) { setDl((d: any) => ({ ...d, busy: false, err: e.message })); }
  }

  return (
    <>
      <PageTitle title="Armazenamento e Arquivamento" sub="Espaço do banco, backups e histórico antigo guardado no Google Drive"
        action={<button className={btnP} onClick={runNow} disabled={busy || running}>{running ? "Arquivamento em andamento..." : "Arquivar agora"}</button>} />
      {msg && <div className="mb-4"><Alert kind={msg.k}>{msg.m}</Alert></div>}

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title="Utilização do banco de dados" className="lg:col-span-2">
          {usage ? (
            <>
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span><b className="text-xl">{pct.toLocaleString("pt-BR")}%</b> usado</span>
                <span className="text-slate-500">{mb(usage.db_bytes)} MB de {mb(usage.limit_bytes)} MB (livre: {mb(usage.limit_bytes - usage.db_bytes)} MB)</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className={cx("h-3 rounded-full", bar)} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} /></div>
              <p className="mt-2 text-xs text-slate-500">O arquivamento automático é iniciado ao atingir <b>{settings.archive_threshold_percent ?? 80}%</b>. Dados do sistema: {mb(usage.app_bytes)} MB.</p>
            </>
          ) : <p className="text-sm text-slate-400">Indisponível.</p>}
        </Card>
        <Card title="Resumo">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-slate-500">Último arquivamento</dt><dd>{last ? fmtDate(last.finished_at || last.started_at) : "Nenhum ainda"}</dd></div>
            <div><dt className="text-xs text-slate-500">Última verificação automática</dt><dd>{lastCheck?.at ? `${fmtDate(lastCheck.at)} (${lastCheck.percent}%)` : "—"}</dd></div>
            <div><dt className="text-xs text-slate-500">Registros arquivados (movimentações)</dt><dd>{archived.toLocaleString("pt-BR")}</dd></div>
            <div><dt className="text-xs text-slate-500">Teste de restauração</dt><dd>{restoreOk ? fmtDate(restoreOk) : <span className="text-amber-700">ainda não realizado</span>}</dd></div>
          </dl>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card title="Configurações do arquivamento">
          <form onSubmit={saveSettings} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Iniciar ao atingir (%)" hint="Entre 50 e 95"><input className={inp} inputMode="decimal" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} /></Field>
              <Field label="Manter no app (dias)" hint="Histórico mais recente que isso não é arquivado"><input className={inp} inputMode="numeric" value={form.retention} onChange={(e) => setForm({ ...form, retention: e.target.value.replace(/\D/g, "") })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.audit} onChange={(e) => setForm({ ...form, audit: e.target.checked })} /> Incluir a auditoria antiga no arquivamento</label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.del} onChange={(e) => setForm({ ...form, del: e.target.checked })} />
              <span>Apagar do banco o que foi arquivado <span className="block text-xs text-slate-500">Só pode ser ligado depois de um teste de restauração aprovado. Nesta versão a exclusão ainda não existe.</span></span></label>
            <button className={btnP}>Salvar configurações</button>
          </form>
        </Card>
        <Card title="Arquivos no Google Drive" action={<button className="text-xs text-brand-orange-text" onClick={loadFiles}>Atualizar</button>}>
          {!files ? <Spinner /> : files.configured === false ? (
            <Alert kind="warn">O acesso ao Google Drive ainda não foi configurado no servidor (variáveis GOOGLE_* na Vercel). Veja o passo a passo, item 5.5.</Alert>
          ) : files.error ? <Alert>{files.error}</Alert> : files.files.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhum arquivo ainda. Eles aparecem aqui depois do primeiro arquivamento.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
              {files.files.map((f: any) => (
                <li key={f.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0"><div className="truncate font-mono text-xs">{f.name.replace(/^arquivo_/, "").replace(/\.enc$/, "")}</div><div className="text-xs text-slate-400">{fmtDate(f.createdTime)} · {mb(Number(f.size))} MB</div></div>
                  <button className="shrink-0 text-xs text-brand-orange-text" onClick={() => setDl({ file: f, pass: "" })}>Baixar</button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-400">Os arquivos são criptografados. O download pede a frase-senha e a decifragem acontece no seu navegador.</p>
        </Card>
      </div>

      <Card title="Histórico de arquivamentos">
        {runs.length === 0 ? <p className="text-sm text-slate-400">Nenhum arquivamento realizado.</p> : (
          <Table head={["Data", "Origem", "Situação", "Uso do banco", "Arquivados", "Arquivos", ""]}>
            {runs.map((x) => {
              const [tone, label] = STATUS[x.status] || ["slate", x.status];
              return (
                <tr key={x.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDate(x.started_at)}</td>
                  <td className="px-3 py-2 text-xs">{x.trigger === "manual" ? "Manual" : "Automático"}</td>
                  <td className="px-3 py-2"><Badge tone={tone}>{label}</Badge>{x.status === "falhou" && x.error && <div className="mt-1 max-w-xs truncate text-xs text-rose-700" title={x.error}>{x.error}</div>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{x.db_bytes_before != null ? `${mb(Number(x.db_bytes_before))} MB${x.db_bytes_after != null ? ` → ${mb(Number(x.db_bytes_after))} MB` : ""}` : "—"}</td>
                  <td className="px-3 py-2">{x.movements_archived}</td>
                  <td className="px-3 py-2">{(x.files || []).length}{x.verified && <span className="ml-1 text-xs text-emerald-700">verificados</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                    <button className="mr-3 text-brand-orange-text" onClick={() => setDetail(x)}>Detalhes</button>
                    {x.github_run_url && <a className="text-slate-500 underline" href={x.github_run_url} target="_blank" rel="noreferrer">Registro</a>}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>

      <Modal open={!!dl} onClose={() => !dl?.busy && setDl(null)} title="Baixar e decifrar">
        {dl && (
          <div className="space-y-3">
            <p className="break-all text-xs text-slate-500">{dl.file.name}</p>
            <Field label="Frase-senha do arquivamento" hint="A mesma cadastrada em ARCHIVE_PASSPHRASE no GitHub. Ela não é enviada nem guardada."><input type="password" className={inp} value={dl.pass} onChange={(e) => setDl({ ...dl, pass: e.target.value })} autoFocus autoComplete="off" /></Field>
            {dl.busy && <div className="text-sm text-slate-600">Baixando e decifrando... {dl.progress ?? 0}%</div>}
            {dl.err && <Alert>{dl.err}</Alert>}
            <div className="flex justify-end gap-2"><button className={btnS} onClick={() => setDl(null)} disabled={dl.busy}>Cancelar</button><button className={btnP} onClick={download} disabled={dl.busy}>Baixar</button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Detalhes do arquivamento">
        {detail && (
          <div className="space-y-3 text-sm">
            <div>Início: {fmtDate(detail.started_at)}{detail.finished_at && <> · Fim: {fmtDate(detail.finished_at)}</>}</div>
            <div>Corte do histórico: {detail.cutoff ? fmtDate(detail.cutoff) : "—"} · Limite configurado: {detail.threshold_percent ?? "—"}% · Uso antes: {detail.usage_percent_before ?? "—"}%</div>
            {detail.error && <Alert>{detail.error}</Alert>}
            <div><div className="mb-1 text-xs font-medium text-slate-500">Linhas por arquivo</div>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto font-mono text-xs">{Object.entries(detail.rows_by_table || {}).map(([k, v]: any) => <li key={k} className="flex justify-between"><span>{k}</span><span>{v}</span></li>)}</ul></div>
            <div><div className="mb-1 text-xs font-medium text-slate-500">Arquivos enviados</div>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto font-mono text-[11px]">{(detail.files || []).map((f: any) => <li key={f.name} className="break-all">{f.name} · {mb(f.bytes)} MB</li>)}</ul></div>
          </div>
        )}
      </Modal>
    </>
  );
}
