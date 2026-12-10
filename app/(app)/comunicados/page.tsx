"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, btnP, btnS, cx, inp } from "@/components/ui";
import { fmtDate, relevant } from "@/lib/util";

const AUD: Record<string, string> = { todos: "Todos", gerentes: "Somente gerentes", funcionarios: "Somente funcionários", usuarios: "Usuários específicos" };

export default function Comunicados() {
  const { profile, isManager } = useAuth();
  const [rows, setRows] = useState<any[] | null>(null);
  const [reads, setReads] = useState<Set<string>>(new Set());
  const [users, setUsers] = useState<any[]>([]);
  const [showArch, setShowArch] = useState(false);
  const [form, setForm] = useState<any>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from("announcements").select("id,title,body,priority,audience,target_users,pinned,archived,created_at,autor:profiles(full_name)")
        .order("pinned", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("announcement_reads").select("announcement_id"),
    ]);
    setRows(a.data || []);
    setReads(new Set((b.data || []).map((x: any) => x.announcement_id)));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (isManager) supabase.from("profiles").select("id,full_name").eq("status", "ativo").order("full_name").then(({ data }) => setUsers(data || []));
  }, [isManager]);

  async function markRead(id: string) {
    await supabase.from("announcement_reads").insert({ announcement_id: id, user_id: profile!.id });
    load();
  }
  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) { setErr("Informe título e conteúdo."); return; }
    if (form.audience === "usuarios" && form.target_users.length === 0) { setErr("Selecione ao menos um usuário."); return; }
    const { error } = await supabase.from("announcements").insert({
      title: form.title.trim(), body: form.body.trim(), priority: form.priority, audience: form.audience,
      target_users: form.audience === "usuarios" ? form.target_users : [], pinned: form.pinned,
    });
    if (error) { setErr(error.message); return; }
    setForm(null); load();
  }
  async function patch(id: string, v: any) { await supabase.from("announcements").update(v).eq("id", id); load(); }
  async function remove(id: string) {
    if (!confirm("Excluir este comunicado definitivamente?")) return;
    await supabase.from("announcements").delete().eq("id", id); load();
  }

  if (!rows) return <div className="flex justify-center py-20"><Spinner /></div>;
  const list = rows.filter((a) => showArch || !a.archived);

  return (
    <>
      <PageTitle title="Comunicados" sub="Avisos e orientações internas"
        action={isManager && <button className={btnP} onClick={() => { setErr(""); setForm({ title: "", body: "", priority: "normal", audience: "todos", target_users: [], pinned: false }); }}>+ Novo comunicado</button>} />
      <label className="mb-3 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={showArch} onChange={(e) => setShowArch(e.target.checked)} /> Mostrar arquivados</label>
      <div className="space-y-3">
        {list.length === 0 && <Card><p className="text-sm text-slate-400">Nenhum comunicado.</p></Card>}
        {list.map((a) => {
          const unread = relevant(a, profile as any) && !reads.has(a.id);
          return (
            <div key={a.id} className={cx("rounded-xl border bg-white p-4 shadow-sm", unread ? "border-brand-orange ring-1 ring-brand-orange/30" : "border-slate-200", a.archived && "opacity-60")}>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                {a.pinned && <Badge tone="indigo">Fixado</Badge>}
                {a.priority !== "normal" && <Badge tone={a.priority === "urgente" ? "red" : "amber"}>{a.priority}</Badge>}
                {unread && <Badge tone="blue">Não lido</Badge>}
                {a.archived && <Badge>Arquivado</Badge>}
                {isManager && <Badge>{AUD[a.audience]}</Badge>}
              </div>
              <h3 className="font-semibold text-brand-navy">{a.title}</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span>{fmtDate(a.created_at)} · {a.autor?.full_name}</span>
                {unread && <button className="text-brand-orange-text" onClick={() => markRead(a.id)}>Marcar como lido</button>}
                {isManager && <>
                  <button className="text-brand-orange-text" onClick={() => patch(a.id, { pinned: !a.pinned })}>{a.pinned ? "Desafixar" : "Fixar"}</button>
                  <button className="text-brand-orange-text" onClick={() => patch(a.id, { archived: !a.archived })}>{a.archived ? "Desarquivar" : "Arquivar"}</button>
                  <button className="text-rose-600" onClick={() => remove(a.id)}>Excluir</button>
                </>}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={!!form} onClose={() => setForm(null)} title="Novo comunicado">
        {form && (
          <form onSubmit={publish} className="space-y-3">
            <Field label="Título"><input className={inp} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
            <Field label="Conteúdo"><textarea className={inp} rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prioridade"><select className={inp} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="normal">Normal</option><option value="importante">Importante</option><option value="urgente">Urgente</option></select></Field>
              <Field label="Destinatários"><select className={inp} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>{Object.entries(AUD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            </div>
            {form.audience === "usuarios" && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {users.map((u) => (
                  <label key={u.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.target_users.includes(u.id)} onChange={(e) => setForm({ ...form, target_users: e.target.checked ? [...form.target_users, u.id] : form.target_users.filter((x: string) => x !== u.id) })} /> {u.full_name}
                  </label>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Fixar no topo</label>
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setForm(null)}>Cancelar</button><button className={btnP}>Publicar</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
