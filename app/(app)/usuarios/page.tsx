"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, PageTitle, Spinner, Table, btnP, btnS, cx, inp } from "@/components/ui";
import { ACTION_LABELS, fmtDate } from "@/lib/util";
import AuditTab from "@/components/AuditTab";

const CODE_COLS = "id,code_hint,role,note,max_uses,uses,expires_at,revoked_at,created_at,used_by,used_at";

function codeStatus(c: any) {
  if (c.revoked_at) return { l: "Revogado", t: "slate" };
  if (c.uses >= c.max_uses) return { l: "Utilizado", t: "blue" };
  if (new Date(c.expires_at) < new Date()) return { l: "Expirado", t: "amber" };
  return { l: "Disponível", t: "green" };
}

export default function Usuarios() {
  const { isManager, profile } = useAuth();
  const [tab, setTab] = useState<"painel" | "usuarios" | "codigos" | "auditoria">("painel");
  const [users, setUsers] = useState<any[] | null>(null);
  const [codes, setCodes] = useState<any[]>([]);
  const [acts, setActs] = useState<any[]>([]);
  const [annCount, setAnnCount] = useState(0);
  const [err, setErr] = useState("");
  const [role, setRole] = useState("funcionario");
  const [hours, setHours] = useState(72);
  const [note, setNote] = useState("");
  const [fresh, setFresh] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const [u, c, a, n] = await Promise.all([
      supabase.rpc("list_users"),
      supabase.from("invite_codes").select(CODE_COLS).order("created_at", { ascending: false }),
      supabase.from("activity_log").select("id,action,details,created_at,autor:profiles(full_name)").order("created_at", { ascending: false }).limit(20),
      supabase.from("announcements").select("id", { count: "exact", head: true }),
    ]);
    if (u.error) setErr(u.error.message);
    setUsers(u.data || []); setCodes(c.data || []); setActs(a.data || []); setAnnCount(n.count || 0);
  }, []);
  useEffect(() => { if (isManager) load(); }, [isManager, load]);

  if (!isManager) return <Alert>Área exclusiva para gerentes.</Alert>;
  if (!users) return <div className="flex justify-center py-20"><Spinner /></div>;

  const name = (id: string) => users.find((u) => u.id === id)?.full_name || "—";
  async function access(id: string, v: any) {
    setErr("");
    const { error } = await supabase.rpc("set_user_access", { p_user: id, ...v });
    if (error) setErr(error.message);
    load();
  }
  async function gen() {
    setErr(""); setFresh(""); setCopied(false);
    const { data, error } = await supabase.rpc("create_invite", { p_role: role, p_valid_hours: hours, p_note: note || null });
    if (error) { setErr(error.message); return; }
    setFresh(data); setNote(""); load();
  }
  async function revoke(id: string) {
    if (!confirm("Revogar este código?")) return;
    const { error } = await supabase.rpc("revoke_invite", { p_id: id });
    if (error) setErr(error.message);
    load();
  }

  const active = users.filter((u) => u.status === "ativo").length;
  const available = codes.filter((c) => codeStatus(c).l === "Disponível").length;
  const kpi = [
    { l: "Total de usuários", v: users.length }, { l: "Ativos", v: active }, { l: "Inativos / bloqueados", v: users.length - active },
    { l: "Códigos disponíveis", v: available }, { l: "Comunicados publicados", v: annCount },
  ];

  return (
    <>
      <PageTitle title="Usuários" sub="Painel administrativo" />
      <div className="mb-4 grid grid-cols-4 rounded-lg bg-slate-200/60 p-1 text-sm sm:max-w-lg">
        {([["painel", "Painel"], ["usuarios", "Usuários"], ["codigos", "Códigos"], ["auditoria", "Auditoria"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cx("rounded-md py-1.5 font-medium", tab === k ? "bg-white shadow-sm" : "text-slate-500")}>{l}</button>
        ))}
      </div>
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}

      {tab === "painel" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {kpi.map((k) => <div key={k.l} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="text-xs text-slate-500">{k.l}</div><div className="mt-1 text-2xl font-semibold">{k.v}</div></div>)}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Últimos cadastros">
              <ul className="space-y-2 text-sm">{[...users].reverse().slice(0, 6).map((u) => (
                <li key={u.id} className="flex justify-between"><span>{u.full_name} <span className="text-xs text-slate-400">({u.role})</span></span><span className="text-xs text-slate-400">{fmtDate(u.created_at)}</span></li>
              ))}</ul>
            </Card>
            <Card title="Atividades recentes">
              <ul className="space-y-2 text-sm">{acts.map((a) => (
                <li key={a.id} className="flex justify-between gap-3"><span>{ACTION_LABELS[a.action] || a.action} <span className="text-xs text-slate-400">· {a.autor?.full_name || "sistema"}</span></span><span className="whitespace-nowrap text-xs text-slate-400">{fmtDate(a.created_at)}</span></li>
              ))}</ul>
            </Card>
          </div>
        </div>
      )}

      {tab === "usuarios" && (
        <Card>
          <Table head={["Nome", "E-mail", "Perfil", "Situação", "Pode registrar saídas"]}>
            {users.map((u) => {
              const self = u.id === profile?.id;
              return (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-medium">{u.full_name}{self && <span className="ml-1 text-xs text-slate-400">(você)</span>}</td>
                  <td className="px-3 py-2 text-slate-500">{u.email}</td>
                  <td className="px-3 py-2">
                    <select className={cx(inp, "w-auto py-1")} value={u.role} disabled={self} onChange={(e) => access(u.id, { p_role: e.target.value })}>
                      <option value="funcionario">Funcionário</option><option value="gerente">Gerente</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <select className={cx(inp, "w-auto py-1")} value={u.status} disabled={self} onChange={(e) => access(u.id, { p_status: e.target.value })}>
                      <option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="bloqueado">Bloqueado</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    {u.role === "gerente" ? <span className="text-xs text-slate-400">sempre</span> :
                      <input type="checkbox" className="h-4 w-4" checked={u.can_register_exits} onChange={(e) => access(u.id, { p_can_exit: e.target.checked })} />}
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>
      )}

      {tab === "codigos" && (
        <div className="space-y-5">
          <Card title="Gerar código de cadastro">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Função autorizada"><select className={inp} value={role} onChange={(e) => setRole(e.target.value)}><option value="funcionario">Funcionário</option><option value="gerente">Gerente</option></select></Field>
              <Field label="Validade"><select className={inp} value={hours} onChange={(e) => setHours(Number(e.target.value))}><option value={24}>24 horas</option><option value={72}>3 dias</option><option value={168}>7 dias</option><option value={720}>30 dias</option></select></Field>
              <div className="sm:col-span-2"><Field label="Para quem? (opcional)"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} /></Field></div>
            </div>
            <button className={cx(btnP, "mt-3")} onClick={gen}>Gerar código</button>
            {fresh && (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <div className="text-xs text-emerald-800">Copie agora — por segurança, o código completo não será exibido novamente.</div>
                <div className="my-2 font-mono text-2xl font-semibold tracking-widest">{fresh}</div>
                <button className={btnS} onClick={() => { navigator.clipboard.writeText(fresh); setCopied(true); }}>{copied ? "Copiado!" : "Copiar"}</button>
              </div>
            )}
          </Card>
          <Card title="Códigos gerados">
            <Table head={["Final", "Função", "Observação", "Validade", "Situação", "Utilizado por", ""]}>
              {codes.map((c) => {
                const s = codeStatus(c);
                return (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono">…{c.code_hint}</td>
                    <td className="px-3 py-2">{c.role}</td>
                    <td className="px-3 py-2 text-slate-500">{c.note || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDate(c.expires_at)}</td>
                    <td className="px-3 py-2"><Badge tone={s.t}>{s.l}</Badge></td>
                    <td className="px-3 py-2 text-xs">{c.used_by ? `${name(c.used_by)} · ${fmtDate(c.used_at)}` : "—"}</td>
                    <td className="px-3 py-2 text-right">{s.l === "Disponível" && <button className="text-xs text-rose-600" onClick={() => revoke(c.id)}>Revogar</button>}</td>
                  </tr>
                );
              })}
            </Table>
            {codes.length === 0 && <p className="py-4 text-center text-sm text-slate-400">Nenhum código gerado.</p>}
          </Card>
        </div>
      )}
      {tab === "auditoria" && <AuditTab users={users} />}
    </>
  );
}
