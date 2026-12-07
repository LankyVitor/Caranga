"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, PageTitle, Spinner, btnS, cx, inp } from "@/components/ui";
import PeriodPicker from "@/components/PeriodPicker";
import { fmtDate, fmtQty, periodRange, typeLabel, typeTone } from "@/lib/util";

export default function Historico() {
  const { isManager } = useAuth();
  const [k, setK] = useState("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState("");
  const [user, setUser] = useState("");
  const [prod, setProd] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.from("profiles").select("id,full_name").order("full_name").then(({ data }) => setUsers(data || []));
  }, []);

  const load = useCallback(async () => {
    setRows(null); setErr("");
    const { from: f, to: t } = periodRange(k, from, to);
    let q = supabase.from("movements")
      .select("id,seq,type,command,notes,created_at,reversed_at,reverses_id,user_id,autor:profiles!movements_user_id_fkey(full_name),revisor:profiles!movements_reversed_by_fkey(full_name),movement_items(quantity,products(id,code,name,unit))")
      .gte("created_at", f.toISOString()).lt("created_at", t.toISOString())
      .order("seq", { ascending: false }).limit(500);
    if (type) q = q.eq("type", type);
    if (user) q = q.eq("user_id", user);
    const { data, error } = await q;
    if (error) { setErr(error.message); setRows([]); return; }
    setRows(data || []);
  }, [k, from, to, type, user]);
  useEffect(() => { load(); }, [load]);

  async function estornar(m: any) {
    const reason = window.prompt(`Estornar a movimentação nº ${m.seq}? Informe o motivo (opcional):`);
    if (reason === null) return;
    const { error } = await supabase.rpc("reverse_movement", { p_movement_id: m.id, p_reason: reason || null });
    if (error) { alert(error.message); return; }
    load();
  }

  const pq = prod.trim().toLowerCase();
  const list = (rows || []).filter((m) => !pq || (m.movement_items || []).some((i: any) => String(i.products?.code) === pq || i.products?.name.toLowerCase().includes(pq)));

  return (
    <>
      <PageTitle title="Histórico de movimentações" sub="Todas as entradas, saídas e estornos" />
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <PeriodPicker k={k} setK={setK} from={from} setFrom={setFrom} to={to} setTo={setTo} />
          <select className={cx(inp, "max-w-[9rem]")} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos os tipos</option><option value="entrada">Entradas</option><option value="saida">Saídas</option><option value="estorno">Estornos</option>
          </select>
          <select className={cx(inp, "max-w-[11rem]")} value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">Todos os usuários</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <input className={cx(inp, "max-w-[11rem]")} placeholder="Produto (nome/código)" value={prod} onChange={(e) => setProd(e.target.value)} />
        </div>
        {err && <Alert>{err}</Alert>}
        {!rows ? <div className="flex justify-center py-10"><Spinner /></div> : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Nenhuma movimentação encontrada.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((m) => (
              <li key={m.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-slate-500">#{m.seq}</span>
                  <Badge tone={typeTone(m.type)}>{typeLabel(m.type)}</Badge>
                  {m.reversed_at && <Badge tone="amber">Estornada em {fmtDate(m.reversed_at)} por {m.revisor?.full_name}</Badge>}
                  <span className="text-xs text-slate-500">{fmtDate(m.created_at)} · {m.autor?.full_name}</span>
                  {isManager && m.type !== "estorno" && !m.reversed_at && (
                    <button className={cx(btnS, "ml-auto px-2 py-1 text-xs")} onClick={() => estornar(m)}>Estornar</button>
                  )}
                </div>
                <div className="mt-1 text-sm">
                  {(m.movement_items || []).map((i: any) => `${i.products?.name} — ${fmtQty(i.quantity)} ${i.products?.unit}`).join(" · ")}
                </div>
                {(m.notes || m.command) && (
                  <div className="mt-0.5 text-xs text-slate-400">
                    {m.command && <span className="mr-3 font-mono">{m.command}</span>}{m.notes}
                  </div>
                )}
                <div className="mt-0.5 font-mono text-[10px] text-slate-300">{m.id}</div>
              </li>
            ))}
          </ul>
        )}
        {rows && rows.length >= 500 && <p className="mt-3 text-xs text-slate-400">Mostrando as 500 mais recentes. Refine o período para ver outras.</p>}
      </Card>
    </>
  );
}
