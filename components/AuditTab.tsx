"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Spinner, cx, inp } from "@/components/ui";
import { ACTION_LABELS, fmtDate } from "@/lib/util";

const show = (v: any) => (v === null || v === undefined ? "∅" : typeof v === "object" ? JSON.stringify(v) : String(v));
function diff(o: any, n: any) {
  const keys = Array.from(new Set([...Object.keys(n || {}), ...Object.keys(o || {})]));
  return keys
    .filter((k) => !o || !n || JSON.stringify(o[k]) !== JSON.stringify(n[k]))
    .map((k) => (o && n ? `${k}: ${show(o[k])} → ${show(n[k])}` : `${k}: ${show((n || o)[k])}`));
}

export default function AuditTab({ users }: { users: any[] }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [action, setAction] = useState("");
  const [user, setUser] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    (async () => {
      setRows(null);
      let query = supabase.from("activity_log")
        .select("id,user_id,action,entity,entity_id,description,old_values,new_values,created_at,autor:profiles(full_name)")
        .order("id", { ascending: false }).limit(300);
      if (action) query = query.eq("action", action);
      if (user) query = query.eq("user_id", user);
      const { data } = await query;
      setRows(data || []);
    })();
  }, [action, user]);

  const list = (rows || []).filter((r) => !q || `${r.description || ""} ${r.entity_id || ""} ${ACTION_LABELS[r.action] || r.action}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="mb-3 text-xs text-slate-500">Registros de auditoria são somente leitura: o banco impede alteração e exclusão. Tentativas de login com senha errada ficam nos logs de Auth do Supabase.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <select className={cx(inp, "max-w-[13rem]")} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Todas as atividades</option>
          {Object.entries(ACTION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className={cx(inp, "max-w-[12rem]")} value={user} onChange={(e) => setUser(e.target.value)}>
          <option value="">Todos os usuários</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <input className={cx(inp, "max-w-[12rem]")} placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows ? <div className="flex justify-center py-8"><Spinner /></div> : list.length === 0 ? <p className="py-4 text-center text-sm text-slate-400">Nenhum registro.</p> : (
        <ul className="divide-y divide-slate-100">
          {list.map((r) => {
            const d = r.old_values || r.new_values ? diff(r.old_values, r.new_values) : [];
            return (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{ACTION_LABELS[r.action] || r.action}</span>
                  <span className="text-xs text-slate-400">{fmtDate(r.created_at)} · {r.autor?.full_name || "sistema"}</span>
                </div>
                {r.description && <div className="text-slate-600">{r.description}</div>}
                {d.length > 0 && <div className="mt-0.5 break-words font-mono text-[11px] text-slate-500">{d.join(" | ")}</div>}
                {r.entity_id && <div className="font-mono text-[10px] text-slate-300">{r.entity} · {r.entity_id}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
