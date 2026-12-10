"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, Table, btnP, btnS, cx, inp } from "@/components/ui";
import PeriodPicker from "@/components/PeriodPicker";
import CustomerField from "@/components/CustomerField";
import { equiv, fmtBRL, fmtQty, periodRange, typeLabel, typeTone } from "@/lib/util";

const one = (x: any) => (Array.isArray(x) ? x[0] : x);
const normKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/[%_\\]/g, "");
const fmtDT = (s: string) => { const d = new Date(s); return `${d.toLocaleDateString("pt-BR")} às ${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`; };

export default function Historico() {
  const { isManager, canExit } = useAuth();
  const [k, setK] = useState("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState("");
  const [user, setUser] = useState("");
  const [prod, setProd] = useState("");
  const [cust, setCust] = useState("");
  const [dcust, setDcust] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [editErr, setEditErr] = useState("");

  useEffect(() => { supabase.from("profiles").select("id,full_name").order("full_name").then(({ data }) => setUsers(data || [])); }, []);
  useEffect(() => { const id = setTimeout(() => setDcust(cust), 300); return () => clearTimeout(id); }, [cust]);

  const load = useCallback(async () => {
    setRows(null); setErr("");
    const { from: f, to: t } = periodRange(k, from, to);
    const ck = normKey(dcust);
    const embed = canExit ? (ck ? "movement_customers!inner(customer_name,customer_key)" : "movement_customers(customer_name,customer_key)") : "";
    let q = supabase.from("movements")
      .select(`id,seq,type,command,notes,created_at,reversed_at,reverses_id,user_id,autor:profiles!movements_user_id_fkey(full_name),revisor:profiles!movements_reversed_by_fkey(full_name),movement_items(quantity,products(id,code,name,unit,stock_controlled),movement_item_values(unit_price,line_total),adjustment_items(previous_qty,counted_qty,delta,reason),movement_item_lots(qty_delta,product_lots(lot_code))),movement_totals(total_value)${embed ? "," + embed : ""}`)
      .gte("created_at", f.toISOString()).lt("created_at", t.toISOString())
      .order("seq", { ascending: false }).limit(500);
    if (type) q = q.eq("type", type);
    if (user) q = q.eq("user_id", user);
    if (ck && canExit) q = q.like("movement_customers.customer_key", `%${ck}%`);
    const { data, error } = await q;
    if (error) { setErr(error.message); setRows([]); return; }
    setRows(data || []);
  }, [k, from, to, type, user, dcust, canExit]);
  useEffect(() => { load(); }, [load]);

  async function estornar(m: any) {
    const reason = window.prompt(`Estornar a movimentação nº ${m.seq}? Informe a justificativa (obrigatória):`);
    if (reason === null) return;
    if (reason.trim().length < 3) { alert("A justificativa é obrigatória (mínimo 3 caracteres)."); return; }
    let { error } = await supabase.rpc("reverse_movement", { p_movement_id: m.id, p_reason: reason.trim() });
    if (error && error.message.includes("resolução administrativa")) {
      if (!window.confirm(`${error.message}\n\nConfirmar o estorno SEM ajustar o saldo atual? A decisão ficará registrada na auditoria.`)) return;
      ({ error } = await supabase.rpc("reverse_movement", { p_movement_id: m.id, p_reason: reason.trim(), p_confirm_no_stock: true }));
    }
    if (error) { alert(error.message); return; }
    load();
  }
  async function saveCustomer(e: React.FormEvent) {
    e.preventDefault(); setEditErr("");
    const { error } = await supabase.rpc("set_movement_customer", { p_movement: edit.m.id, p_name: edit.name, p_reason: edit.reason });
    if (error) { setEditErr(error.message); return; }
    setEdit(null); load();
  }

  const pq = prod.trim().toLowerCase();
  const list = (rows || []).filter((m) => !pq || (m.movement_items || []).some((i: any) => String(i.products?.code) === pq || i.products?.name.toLowerCase().includes(pq)));
  const custName = (m: any) => (m.type !== "saida" || !canExit ? null : one(m.movement_customers)?.customer_name || "Cliente não identificado");
  const total = (m: any) => one(m.movement_totals)?.total_value;

  // resumo quando há filtro por cliente
  const valid = list.filter((m) => m.type === "saida" && !m.reversed_at);
  const sumCents = valid.reduce((s, m) => s + Math.round(Number(total(m) || 0) * 100), 0) / 100;
  const prodAgg: Record<string, any> = {};
  valid.forEach((m) => (m.movement_items || []).forEach((i: any) => { const p = (prodAgg[i.products?.code] = prodAgg[i.products?.code] || { name: i.products?.name, unit: i.products?.unit, qty: 0 }); p.qty += Number(i.quantity); }));

  const Details = ({ m }: { m: any }) => (
    <div className="space-y-1 text-sm">
      {(m.movement_items || []).map((i: any, idx: number) => {
        const v = one(i.movement_item_values); const ad = one(i.adjustment_items);
        return (
          <div key={idx} className="flex justify-between gap-3">
            <span>{i.products?.name} — {ad ? <>{fmtQty(ad.previous_qty)} → <b>{fmtQty(ad.counted_qty)}</b> {i.products?.unit} ({ad.delta > 0 ? "+" : ""}{fmtQty(ad.delta)}){ad.reason ? <span className="text-slate-400"> · {ad.reason}</span> : null}</> : <>{fmtQty(i.quantity)} {i.products?.unit}{i.products?.unit === "dz" && <span className="text-slate-400"> (= {equiv("dz", i.quantity)})</span>}</>}
              {v && <span className="text-slate-400"> × {fmtBRL(v.unit_price)}</span>}
              {i.products?.stock_controlled === false && <span className="ml-1 text-[11px] italic text-slate-400">(estoque não controlado)</span>}
              {(i.movement_item_lots || []).length > 0 && <span className="text-slate-400"> · lote {(i.movement_item_lots || []).map((x: any) => `${one(x.product_lots)?.lot_code} (${x.qty_delta > 0 ? "+" : ""}${fmtQty(x.qty_delta)})`).join(", ")}</span>}
            </span>
            {v && <span>{fmtBRL(v.line_total)}</span>}
          </div>
        );
      })}
      {total(m) != null && <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold"><span>Total</span><span>{fmtBRL(total(m))}</span></div>}
      {(m.notes || m.command) && <div className="text-xs text-slate-500">{m.command && <span className="mr-3 font-mono">{m.command}</span>}{m.notes && <span><b>Obs.:</b> {m.notes}</span>}</div>}
      <div className="font-mono text-[10px] text-slate-300">{m.id}</div>
    </div>
  );
  const Actions = ({ m }: { m: any }) => (
    <div className="flex flex-wrap gap-2">
      {isManager && m.type === "saida" && <button className={cx(btnS, "px-2 py-1 text-xs")} onClick={() => { setEditErr(""); setEdit({ m, name: one(m.movement_customers)?.customer_name || "", reason: "" }); }}>Corrigir cliente</button>}
      {isManager && m.type !== "estorno" && m.type !== "ajuste" && !m.reversed_at && <button className={cx(btnS, "px-2 py-1 text-xs")} onClick={() => estornar(m)}>Estornar</button>}
    </div>
  );
  const Status = ({ m }: { m: any }) => (m.reversed_at ? <Badge tone="amber">Estornada em {fmtDT(m.reversed_at)} por {m.revisor?.full_name}</Badge> : null);

  return (
    <>
      <PageTitle title="Histórico de movimentações" sub="Todas as entradas, saídas, ajustes e estornos" />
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
          {canExit && <input className={cx(inp, "max-w-[13rem]")} placeholder="Cliente (nome ou parte)" value={cust} onChange={(e) => setCust(e.target.value)} />}
        </div>
        {err && <Alert>{err}</Alert>}
        {canExit && dcust.trim() && rows && (
          <div className="mb-4 rounded-xl bg-orange-50 p-3 text-sm">
            <div><b>Compras registradas (sem estornadas):</b> {valid.length} · <b>Valor total das saídas:</b> {fmtBRL(sumCents)}</div>
            <div className="mt-1 text-xs text-slate-600"><b>Mercadorias adquiridas:</b> {Object.values(prodAgg).map((p: any) => `${p.name} ${fmtQty(p.qty)} ${p.unit}`).join(" · ") || "—"}</div>
          </div>
        )}
        {!rows ? <div className="flex justify-center py-10"><Spinner /></div> : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Nenhuma movimentação encontrada.</p>
        ) : (
          <>
            {/* Desktop */}
            <div className="hidden md:block">
              <Table head={["Data", "Tipo", ...(canExit ? ["Cliente"] : []), "Produtos", "Valor total", "Responsável", ""]}>
                {list.flatMap((m) => {
                  const cn = custName(m);
                  const rowsOut = [
                    <tr key={m.id} className={m.reversed_at ? "bg-slate-50 text-slate-400" : ""}>
                      <td className="whitespace-nowrap px-3 py-2 text-xs"><span className="font-mono text-slate-400">#{m.seq}</span><br />{fmtDT(m.created_at)}</td>
                      <td className="px-3 py-2"><Badge tone={typeTone(m.type)}>{typeLabel(m.type)}</Badge>{m.reversed_at && <div className="mt-1"><Status m={m} /></div>}</td>
                      {canExit && <td className="px-3 py-2">{cn ? <span className={cx("font-semibold", cn === "Cliente não identificado" ? "text-xs font-normal italic text-slate-400" : "text-brand-navy")}>{cn}</span> : "—"}</td>}
                      <td className="px-3 py-2">{(m.movement_items || []).length}{(m.movement_items || []).length === 1 ? ` · ${m.movement_items[0].products?.name}` : ""}<button className="ml-2 text-xs text-brand-orange-text" onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? "ocultar" : "detalhes"}</button></td>
                      <td className="px-3 py-2 font-semibold">{total(m) != null ? fmtBRL(total(m)) : "—"}</td>
                      <td className="px-3 py-2 text-xs">{m.autor?.full_name}</td>
                      <td className="px-3 py-2"><Actions m={m} /></td>
                    </tr>,
                  ];
                  if (open === m.id) rowsOut.push(<tr key={m.id + "d"}><td colSpan={canExit ? 7 : 6} className="bg-slate-50 px-4 py-3"><Details m={m} /></td></tr>);
                  return rowsOut;
                })}
              </Table>
            </div>
            {/* Celular / tablet */}
            <ul className="space-y-3 md:hidden">
              {list.map((m) => {
                const cn = custName(m);
                return (
                  <li key={m.id} className={cx("rounded-xl border p-3", m.reversed_at ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white")}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold uppercase tracking-wide text-brand-navy">{typeLabel(m.type)} — {fmtDT(m.created_at)}</div>
                      <span className="font-mono text-[10px] text-slate-400">#{m.seq}</span>
                    </div>
                    {cn && <div className={cx("mt-1 text-base", cn === "Cliente não identificado" ? "italic text-slate-400" : "font-bold text-brand-navy")}>Cliente: {cn}</div>}
                    <Status m={m} />
                    <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
                      <li>Mercadorias: {(m.movement_items || []).length} produto(s)</li>
                      {total(m) != null && <li>Valor total: <b>{fmtBRL(total(m))}</b></li>}
                      <li>Responsável: {m.autor?.full_name}</li>
                      {m.notes && <li>Observações: {m.notes}</li>}
                    </ul>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button className="text-xs text-brand-orange-text" onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? "Ocultar detalhes" : "Ver detalhes"}</button>
                      <Actions m={m} />
                    </div>
                    {open === m.id && <div className="mt-2 rounded-lg bg-slate-50 p-2"><Details m={m} /></div>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {rows && rows.length >= 500 && <p className="mt-3 text-xs text-slate-400">Mostrando as 500 mais recentes. Refine o período para ver outras.</p>}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Corrigir cliente — saída nº ${edit.m.seq}` : ""}>
        {edit && (
          <form onSubmit={saveCustomer} className="space-y-3">
            <p className="text-sm text-slate-500">Cliente atual: <b>{one(edit.m.movement_customers)?.customer_name || "não identificado"}</b>. Esta correção não altera quantidades, estoque, preços nem o valor da operação; a identificação anterior fica na auditoria.</p>
            <CustomerField value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} label="Nova identificação (vazio = remover)" />
            <Field label="Justificativa (obrigatória)"><textarea className={inp} rows={2} value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></Field>
            {editErr && <Alert>{editErr}</Alert>}
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setEdit(null)}>Cancelar</button><button className={btnP} disabled={edit.reason.trim().length < 3}>Salvar correção</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
