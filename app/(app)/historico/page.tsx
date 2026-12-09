"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, PageTitle, Spinner, btnS, cx, inp } from "@/components/ui";
import PeriodPicker from "@/components/PeriodPicker";
import { fmtBRL, fmtDate, fmtQty, periodRange, typeLabel, typeTone } from "@/lib/util";

const one = (x: any) => (Array.isArray(x) ? x[0] : x);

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
      .select("id,seq,type,command,notes,created_at,reversed_at,reverses_id,user_id,autor:profiles!movements_user_id_fkey(full_name),revisor:profiles!movements_reversed_by_fkey(full_name),movement_items(quantity,products(id,code,name,unit),movement_item_values(unit_price,line_total),adjustment_items(previous_qty,counted_qty,delta,reason),movement_item_lots(qty_delta,product_lots(lot_code))),movement_totals(total_value)")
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
    const reason = window.prompt(`Estornar a movimentação nº ${m.seq}? Informe a justificativa (obrigatória):`);
    if (reason === null) return;
    if (reason.trim().length < 3) { alert("A justificativa é obrigatória (mínimo 3 caracteres)."); return; }
    const { error } = await supabase.rpc("reverse_movement", { p_movement_id: m.id, p_reason: reason.trim() });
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
            <option value="">Todos os tipos</option><option value="entrada">Entradas</option><option value="saida">Saídas</option><option value="ajuste">Ajustes</option><option value="estorno">Estornos</option>
          </select>
          <select className={cx(inp, "max-w-[11rem]")} value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">Todos os usuários</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <input className={cx(inp, "max-w-[11rem]")} placeholder="Produto (nome/código)" value={prod} onChange={(e) => setProd(e.target.value)} />
        </div>
        {err && <Alert>{err}</Alert>}
        {rows && list.some((m) => one(m.movement_totals)) && (
          <div className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-sm">Valor das saídas listadas (sem estornadas): <b>{fmtBRL(list.filter((m) => m.type === "saida" && !m.reversed_at).reduce((s, m) => s + Math.round(Number(one(m.movement_totals)?.total_value || 0) * 100), 0) / 100)}</b></div>
        )}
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
                  {isManager && m.type !== "estorno" && m.type !== "ajuste" && !m.reversed_at && (
                    <button className={cx(btnS, "ml-auto px-2 py-1 text-xs")} onClick={() => estornar(m)}>Estornar</button>
                  )}
                </div>
                <div className="mt-1 space-y-0.5 text-sm">
                  {(m.movement_items || []).map((i: any, idx: number) => {
                    const v = one(i.movement_item_values);
                    const ad = one(i.adjustment_items);
                    return (
                      <div key={idx} className="flex justify-between gap-3">
                        <span>{i.products?.name} — {ad ? <>{fmtQty(ad.previous_qty)} → <b>{fmtQty(ad.counted_qty)}</b> {i.products?.unit} ({ad.delta > 0 ? "+" : ""}{fmtQty(ad.delta)}){ad.reason ? <span className="text-slate-400"> · {ad.reason}</span> : null}</> : <>{fmtQty(i.quantity)} {i.products?.unit}</>}{v && <span className="text-slate-400"> × {fmtBRL(v.unit_price)}</span>}{(i.movement_item_lots || []).length > 0 && <span className="text-slate-400"> · lote {(i.movement_item_lots || []).map((x: any) => `${one(x.product_lots)?.lot_code} (${x.qty_delta > 0 ? "+" : ""}${fmtQty(x.qty_delta)})`).join(", ")}</span>}</span>
                        {v && <span>{fmtBRL(v.line_total)}</span>}
                      </div>
                    );
                  })}
                  {one(m.movement_totals) && (
                    <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold"><span>Total</span><span>{fmtBRL(one(m.movement_totals).total_value)}</span></div>
                  )}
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
