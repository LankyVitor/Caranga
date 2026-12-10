"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, Table, btnD, btnS, cx, inp } from "@/components/ui";
import { fmtDate, fmtQty, typeLabel } from "@/lib/util";

const one = (x: any) => (Array.isArray(x) ? x[0] : x);
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dBR = (s: string | null) => (s ? new Date(s + "T00:00:00").toLocaleDateString("pt-BR") : "—");

export default function Lotes() {
  const { isManager } = useAuth();
  const [rows, setRows] = useState<any[] | null>(null);
  const [warn, setWarn] = useState(7);
  const [q, setQ] = useState("");
  const [f, setF] = useState("vigentes");
  const [hist, setHist] = useState<any>(null);
  const [adj, setAdj] = useState<any>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from("product_lots")
        .select("id,lot_code,received_qty,remaining_qty,entry_date,manufactured_on,expires_on,notes,products(code,name,unit),origin:movements!product_lots_origin_movement_id_fkey(seq,created_at,type,autor:profiles!movements_user_id_fkey(full_name))")
        .eq("archived", false).order("expires_on", { ascending: true, nullsFirst: false }),
      supabase.from("app_settings").select("value").eq("key", "expiry_warn_days").maybeSingle(),
    ]);
    setRows(a.data || []);
    setWarn(Number(b.data?.value ?? 7));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!rows) return <div className="flex justify-center py-20"><Spinner /></div>;

  const info = (l: any) => {
    const left = l.expires_on ? Math.round((new Date(l.expires_on + "T00:00:00").getTime() - dayStart()) / 86400000) : null;
    const empty = Number(l.remaining_qty) <= 0;
    if (empty) return { key: "esgotado", tone: "slate", label: "Esgotado", left };
    if (left === null) return { key: "ok", tone: "green", label: "Sem validade", left };
    if (left < 0) return { key: "vencido", tone: "red", label: `Vencido há ${-left} dia(s)`, left };
    if (left === 0) return { key: "avencer", tone: "amber", label: "Vence hoje", left };
    if (left <= warn) return { key: "avencer", tone: "amber", label: `Vence em ${left} dia(s)`, left };
    return { key: "ok", tone: "green", label: `${left} dias`, left };
  };

  const list = rows.filter((l) => {
    const i = info(l);
    const p = l.products;
    if (q && !(String(p.code) === q.trim() || p.name.toLowerCase().includes(q.toLowerCase()) || l.lot_code.toLowerCase().includes(q.toLowerCase()))) return false;
    if (f === "vigentes") return i.key !== "esgotado";
    if (f === "avencer") return i.key === "avencer";
    if (f === "vencidos") return i.key === "vencido" && Number(l.remaining_qty) > 0;
    if (f === "esgotados") return i.key === "esgotado";
    return true;
  });
  const nExp = rows.filter((l) => info(l).key === "vencido" && Number(l.remaining_qty) > 0).length;
  const nSoon = rows.filter((l) => info(l).key === "avencer").length;

  async function openHist(l: any) {
    setHist({ l, rows: null });
    const { data } = await supabase.from("movement_item_lots")
      .select("qty_delta,movement_items(movements(seq,type,created_at,notes,autor:profiles!movements_user_id_fkey(full_name)))")
      .eq("lot_id", l.id);
    const rs = (data || []).map((r: any) => ({ qty: r.qty_delta, m: one(one(r.movement_items)?.movements) })).filter((r: any) => r.m)
      .sort((a: any, b: any) => +new Date(b.m.created_at) - +new Date(a.m.created_at));
    setHist({ l, rows: rs });
  }
  async function applyAdj(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const n = Number(String(adj.qty).replace(",", "."));
    if (isNaN(n) || n < 0) { setErr("Quantidade inválida."); return; }
    const { error } = await supabase.rpc("adjust_lot", { p_lot: adj.l.id, p_new_qty: n, p_reason: adj.reason, p_key: adj.key });
    if (error) { setErr(error.message); return; }
    setAdj(null); load();
  }

  return (
    <>
      <PageTitle title="Lotes e validade" sub="Saídas usam automaticamente o lote com vencimento mais próximo (FEFO); lotes vencidos nunca são usados" />
      {(nExp > 0 || nSoon > 0) && <div className="mb-4"><Alert kind={nExp > 0 ? "err" : "warn"}>{nExp} lote(s) vencido(s) com saldo e {nSoon} vencendo em até {warn} dias.</Alert></div>}
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className={cx(inp, "max-w-xs")} placeholder="Mercadoria, código ou lote" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={cx(inp, "max-w-[12rem]")} value={f} onChange={(e) => setF(e.target.value)}>
            <option value="vigentes">Com saldo</option><option value="avencer">A vencer</option><option value="vencidos">Vencidos</option><option value="esgotados">Esgotados</option><option value="todos">Todos</option>
          </select>
        </div>
        <Table head={["Mercadoria", "Lote", "Validade", "Situação", "Restante", "Recebido", "Entrada", ""]}>
          {list.map((l) => {
            const i = info(l);
            return (
              <tr key={l.id}>
                <td className="px-3 py-2"><span className="font-mono text-xs text-slate-400">{l.products.code}</span> {l.products.name}</td>
                <td className="px-3 py-2 font-mono">{l.lot_code}</td>
                <td className="whitespace-nowrap px-3 py-2">{dBR(l.expires_on)}</td>
                <td className="px-3 py-2"><Badge tone={i.tone}>{i.label}</Badge></td>
                <td className="whitespace-nowrap px-3 py-2 font-semibold">{fmtQty(l.remaining_qty)} {l.products.unit}</td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-500">{fmtQty(l.received_qty)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{dBR(l.entry_date)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                  {isManager && <>
                    <button className="mr-3 text-brand-orange-text" onClick={() => openHist(l)}>Histórico</button>
                    <button className="text-rose-600" onClick={() => { setErr(""); setAdj({ l, qty: String(l.remaining_qty).replace(".", ","), reason: "", key: crypto.randomUUID() }); }}>Ajustar / baixar</button>
                  </>}
                </td>
              </tr>
            );
          })}
        </Table>
        {list.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhum lote. Ative o controle de lotes em Mercadorias e registre uma entrada informando o lote.</p>}
      </Card>

      <Modal open={!!hist} onClose={() => setHist(null)} title={hist ? `Lote ${hist.l.lot_code} — ${hist.l.products.name}` : ""}>
        {hist && (
          <>
            <div className="mb-3 space-y-0.5 rounded-lg bg-slate-50 p-3 text-sm">
              <div><b>Origem:</b> {hist.l.origin ? `${typeLabel(hist.l.origin.type)} nº ${hist.l.origin.seq} em ${fmtDate(hist.l.origin.created_at)} por ${hist.l.origin.autor?.full_name}` : "cadastro inicial do lote"}</div>
              <div><b>Fabricação:</b> {dBR(hist.l.manufactured_on)} · <b>Validade:</b> {dBR(hist.l.expires_on)}</div>
              {hist.l.notes && <div><b>Obs.:</b> {hist.l.notes}</div>}
            </div>
            {!hist.rows ? <Spinner /> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {hist.rows.map((r: any, i: number) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-2">
                    <div><Badge tone={r.m.type === "entrada" ? "green" : r.m.type === "saida" ? "red" : r.m.type === "ajuste" ? "blue" : "amber"}>{typeLabel(r.m.type)}</Badge>
                      <div className="text-xs text-slate-400">#{r.m.seq} · {fmtDate(r.m.created_at)} · {r.m.autor?.full_name}{r.m.notes ? ` · ${r.m.notes}` : ""}</div></div>
                    <b className={Number(r.qty) > 0 ? "text-emerald-600" : "text-rose-600"}>{Number(r.qty) > 0 ? "+" : ""}{fmtQty(r.qty)} {hist.l.products.unit}</b>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Modal>

      <Modal open={!!adj} onClose={() => setAdj(null)} title={adj ? `Ajustar lote ${adj.l.lot_code}` : ""}>
        {adj && (
          <form onSubmit={applyAdj} className="space-y-3">
            <p className="text-sm text-slate-500">Saldo atual do lote: <b>{fmtQty(adj.l.remaining_qty)} {adj.l.products.unit}</b>. Para descartar um lote vencido, informe 0. O ajuste vira uma movimentação nova e atualiza o saldo da mercadoria.</p>
            <Field label="Nova quantidade do lote"><input className={inp} inputMode="decimal" value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value })} /></Field>
            <Field label="Justificativa (obrigatória)"><textarea className={inp} rows={3} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} /></Field>
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setAdj(null)}>Cancelar</button><button className={btnD} disabled={adj.reason.trim().length < 3}>Confirmar ajuste</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
