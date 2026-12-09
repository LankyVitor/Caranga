"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, Table, btnD, btnP, btnS, cx, inp } from "@/components/ui";
import { INT_UNITS, fmtDate, fmtQty } from "@/lib/util";

const num = (s: string) => (s.trim() === "" ? null : Number(s.trim().replace(",", ".")));
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export default function Inventario() {
  const { isManager } = useAuth();
  const [count, setCount] = useState<any>(undefined);
  const [items, setItems] = useState<any[]>([]);
  const [vals, setVals] = useState<Record<string, { c: string; r: string }>>({});
  const [past, setPast] = useState<any[]>([]);
  const [filter, setFilter] = useState("todos");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const { data: c } = await supabase.from("inventory_counts").select("id,status,started_at,finished_at,movement_id").order("started_at", { ascending: false }).limit(10);
    const open = (c || []).find((x: any) => x.status === "aberta") || null;
    setPast((c || []).filter((x: any) => x.status !== "aberta"));
    setCount(open);
    if (!open) { setItems([]); return; }
    const { data } = await supabase.from("inventory_count_items").select("product_id,system_qty,counted_qty,reason,products(code,name,unit,track_lots)").eq("count_id", open.id);
    const sorted = (data || []).sort((a: any, b: any) => a.products.code - b.products.code);
    setItems(sorted);
    const v: any = {};
    sorted.forEach((i: any) => { v[i.product_id] = { c: i.counted_qty == null ? "" : String(i.counted_qty).replace(".", ","), r: i.reason || "" }; });
    setVals(v);
  }, []);
  useEffect(() => { if (isManager) load(); }, [isManager, load]);

  if (!isManager) return <Alert>Inventário disponível apenas para gerentes.</Alert>;
  if (count === undefined) return <div className="flex justify-center py-20"><Spinner /></div>;

  async function start() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("start_inventory");
    setBusy(false);
    if (error) setMsg({ k: "err", m: error.message }); else load();
  }

  const rows = items.map((i) => {
    const v = vals[i.product_id] || { c: "", r: "" };
    const counted = num(v.c);
    const invalid = counted !== null && (isNaN(counted) || counted < 0 || (INT_UNITS.includes(i.products.unit) && counted !== Math.trunc(counted)));
    const diff = counted === null || invalid ? null : r3(counted - Number(i.system_qty));
    return { ...i, v, counted, invalid, diff };
  });
  const hasInvalid = rows.some((r) => r.invalid);
  const plus = rows.filter((r) => r.diff !== null && r.diff > 0);
  const minus = rows.filter((r) => r.diff !== null && r.diff < 0);
  const same = rows.filter((r) => r.diff === 0);
  const notCounted = rows.filter((r) => r.counted === null);
  const shown = rows.filter((r) => {
    if (q && !(String(r.products.code) === q.trim() || r.products.name.toLowerCase().includes(q.toLowerCase()))) return false;
    if (filter === "div") return r.diff !== null && r.diff !== 0;
    if (filter === "pos") return r.diff !== null && r.diff > 0;
    if (filter === "neg") return r.diff !== null && r.diff < 0;
    if (filter === "ok") return r.diff === 0;
    if (filter === "pend") return r.counted === null;
    return true;
  });

  const payload = () => rows.map((r) => ({ product_id: r.product_id, counted_qty: r.invalid ? null : r.counted, reason: r.v.r }));
  async function save(silent = false) {
    if (hasInvalid) { setMsg({ k: "err", m: "Há quantidades inválidas (negativas ou decimais em mercadorias vendidas por unidade)." }); return false; }
    const { error } = await supabase.rpc("save_inventory", { p_count: count.id, p_items: payload() });
    if (error) { setMsg({ k: "err", m: error.message }); return false; }
    if (!silent) setMsg({ k: "ok", m: "Contagem salva." });
    return true;
  }
  async function refresh() {
    setBusy(true);
    if (await save(true)) {
      const { error } = await supabase.rpc("refresh_inventory", { p_count: count.id });
      if (error) setMsg({ k: "err", m: error.message }); else { setMsg({ k: "ok", m: "Saldos do sistema atualizados." }); await load(); }
    }
    setBusy(false);
  }
  async function cancel() {
    if (!confirm_("Cancelar esta conferência? As contagens digitadas serão descartadas.")) return;
    const { error } = await supabase.rpc("cancel_inventory", { p_count: count.id });
    if (error) setMsg({ k: "err", m: error.message }); else { setMsg({ k: "ok", m: "Conferência cancelada." }); load(); }
  }
  async function review() {
    setBusy(true);
    const ok = await save(true);
    setBusy(false);
    if (ok) { setReason(plus.length + minus.length === 0 ? "Conferência sem divergências" : ""); setConfirm(true); }
  }
  async function apply() {
    setBusy(true);
    const { data, error } = await supabase.rpc("apply_inventory", { p_count: count.id, p_reason: reason });
    setBusy(false);
    if (error) { setMsg({ k: "err", m: error.message }); setConfirm(false); return; }
    setConfirm(false);
    setMsg({ k: "ok", m: data.adjusted > 0 ? `Ajuste nº ${data.seq} registrado: ${data.adjusted} mercadoria(s) corrigida(s).` : "Conferência concluída sem divergências." });
    load();
  }

  if (!count)
    return (
      <>
        <PageTitle title="Inventário" sub="Conferência do estoque físico com o estoque do sistema" />
        {msg && <div className="mb-4"><Alert kind={msg.k}>{msg.m}</Alert></div>}
        <Card>
          <p className="mb-4 text-sm text-slate-600">Inicie uma conferência para registrar as quantidades encontradas fisicamente. Nada muda no estoque até você revisar e confirmar os ajustes, que ficam registrados como movimentações de ajuste, sem alterar o histórico anterior.</p>
          <button className={btnP} onClick={start} disabled={busy}>Iniciar conferência</button>
        </Card>
        {past.length > 0 && (
          <Card title="Conferências anteriores" className="mt-5">
            <Table head={["Início", "Fim", "Situação"]}>
              {past.map((p) => (
                <tr key={p.id}><td className="px-3 py-2">{fmtDate(p.started_at)}</td><td className="px-3 py-2">{p.finished_at ? fmtDate(p.finished_at) : "—"}</td>
                  <td className="px-3 py-2"><Badge tone={p.status === "concluida" ? "green" : "slate"}>{p.status === "concluida" ? "Concluída" : "Cancelada"}</Badge></td></tr>
              ))}
            </Table>
          </Card>
        )}
      </>
    );

  return (
    <>
      <PageTitle title="Inventário" sub={`Conferência iniciada em ${fmtDate(count.started_at)}`}
        action={<button className={btnS} onClick={cancel}>Cancelar conferência</button>} />
      {msg && <div className="mb-4"><Alert kind={msg.k}>{msg.m}</Alert></div>}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Sobras (+)", plus.length, "text-emerald-600"], ["Faltas (−)", minus.length, "text-rose-600"], ["Sem divergência", same.length, "text-slate-700"], ["Não contadas", notCounted.length, "text-slate-400"]].map(([l, v, c]: any) => (
          <div key={l} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><div className="text-xs text-slate-500">{l}</div><div className={cx("text-xl font-semibold", c)}>{v}</div></div>
        ))}
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className={cx(inp, "max-w-xs")} placeholder="Buscar por nome ou código" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={cx(inp, "max-w-[12rem]")} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="todos">Todas</option><option value="div">Com divergência</option><option value="pos">Sobras</option><option value="neg">Faltas</option><option value="ok">Sem divergência</option><option value="pend">Não contadas</option>
          </select>
        </div>
        <Table head={["Cód.", "Mercadoria", "Sistema", "Contado", "Diferença", "Observação"]}>
          {shown.map((r) => (
            <tr key={r.product_id}>
              <td className="px-3 py-2 font-mono">{r.products.code}</td>
              <td className="px-3 py-2 font-medium">{r.products.name}{r.products.track_lots && <span className="ml-2"><Badge tone="indigo">Lotes</Badge></span>}</td>
              <td className="whitespace-nowrap px-3 py-2">{fmtQty(r.system_qty)} {r.products.unit}</td>
              <td className="px-3 py-2"><input className={cx(inp, "w-28 py-1", r.invalid && "border-rose-500")} inputMode="decimal" value={r.v.c} onChange={(e) => setVals({ ...vals, [r.product_id]: { ...r.v, c: e.target.value } })} placeholder="—" /></td>
              <td className="px-3 py-2 font-semibold">{r.diff === null ? "—" : r.diff === 0 ? <span className="text-slate-400">0</span> : r.diff > 0 ? <span className="text-emerald-600">+{fmtQty(r.diff)}</span> : <span className="text-rose-600">{fmtQty(r.diff)}</span>}</td>
              <td className="px-3 py-2"><input className={cx(inp, "min-w-[8rem] py-1")} value={r.v.r} onChange={(e) => setVals({ ...vals, [r.product_id]: { ...r.v, r: e.target.value } })} placeholder="motivo (opcional)" /></td>
            </tr>
          ))}
        </Table>
        {shown.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhuma mercadoria neste filtro.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btnS} onClick={() => save()} disabled={busy}>Salvar contagem</button>
          <button className={btnS} onClick={refresh} disabled={busy}>Atualizar saldos do sistema</button>
          <button className={btnP} onClick={review} disabled={busy || (rows.length > 0 && notCounted.length === rows.length)}>Revisar e aplicar ajustes</button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Mercadorias não contadas não são alteradas. Em mercadorias com lotes, falta baixa os lotes de menor validade e sobra cria um lote “AJ” sem validade. Se o estoque mudar durante a conferência, use “Atualizar saldos do sistema”.</p>
      </Card>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirmar ajustes de estoque">
        {plus.length + minus.length === 0 ? <p className="mb-3 text-sm">Nenhuma divergência encontrada. A conferência será concluída sem alterar o estoque.</p> : (
          <ul className="mb-3 max-h-60 divide-y divide-slate-100 overflow-y-auto text-sm">
            {[...minus, ...plus].map((r) => (
              <li key={r.product_id} className="flex justify-between gap-3 py-2">
                <span>{r.products.code} · {r.products.name}</span>
                <span className="whitespace-nowrap">{fmtQty(r.system_qty)} → <b>{fmtQty(r.counted)}</b> <span className={r.diff > 0 ? "text-emerald-600" : "text-rose-600"}>({r.diff > 0 ? "+" : ""}{fmtQty(r.diff)})</span></span>
              </li>
            ))}
          </ul>
        )}
        <Field label="Justificativa do ajuste (obrigatória)"><textarea className={inp} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <p className="mt-2 text-xs text-slate-400">Esta ação cria uma movimentação de ajuste e não pode ser estornada; correções futuras são feitas com um novo ajuste.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className={btnS} onClick={() => setConfirm(false)}>Voltar</button>
          <button className={btnD} onClick={apply} disabled={busy || reason.trim().length < 3}>{busy ? "Aplicando..." : "Confirmar e aplicar"}</button>
        </div>
      </Modal>
    </>
  );
}

function confirm_(m: string) { return window.confirm(m); }
