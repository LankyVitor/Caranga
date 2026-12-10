"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Card, Spinner, Table, btnS, cx, inp } from "@/components/ui";
import { fmtBRL, fmtDate, fmtQty, periodRange } from "@/lib/util";
import { PDF_TABLE, brandSheet, fileBase, pdfHeader } from "@/lib/exportBrand";

export default function CustomerReport({ k, from, to, products, label }: any) {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [prod, setProd] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<any>(null);
  const [det, setDet] = useState<any[] | null>(null);

  useEffect(() => { const id = setTimeout(() => setDq(q), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => {
    let off = false;
    (async () => {
      setRows(null); setErr(""); setSel(null);
      const { from: f, to: t } = periodRange(k, from, to);
      const { data, error } = await supabase.rpc("report_customers", { p_from: f.toISOString(), p_to: t.toISOString(), p_product_code: prod ? Number(prod) : null, p_q: dq || null });
      if (off) return;
      if (error) { setErr(error.message); setRows([]); return; }
      setRows(data || []);
    })();
    return () => { off = true; };
  }, [k, from, to, prod, dq]);

  async function open(c: any) {
    setSel(c); setDet(null);
    const { from: f, to: t } = periodRange(k, from, to);
    const { data } = await supabase.rpc("report_customer_items", { p_key: c.customer_key, p_from: f.toISOString(), p_to: t.toISOString(), p_product_code: prod ? Number(prod) : null });
    setDet(data || []);
  }
  const avg = (c: any) => (c.purchases ? Math.round((Number(c.total_value) / c.purchases) * 100) / 100 : 0);
  const sum = (a: any[], key: string) => a.reduce((s, x) => s + Math.round(Number(x[key]) * 100), 0) / 100;
  const list = rows || [];

  async function excel() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    brandSheet(XLSX, wb, "Relatório por cliente", [["Período", label]]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(list.map((c) => ({
      "Cliente": c.customer_name, "Compras registradas": c.purchases, "Valor total das saídas (R$)": Number(c.total_value),
      "Valor médio por compra (R$)": avg(c), "Última compra": fmtDate(c.last_purchase),
    }))), "Clientes");
    if (det && sel) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(det.map((d) => ({
        "Cliente": sel.customer_name, "Nº": d.seq, "Data": fmtDate(d.created_at), "Código": d.product_code, "Mercadoria": d.product_name,
        "Quantidade": Number(d.qty), "Unidade": d.product_unit, "Preço unitário (R$)": Number(d.unit_price), "Valor (R$)": Number(d.line_total), "Responsável": d.responsible,
      }))), "Compras do cliente");
    }
    XLSX.writeFile(wb, `${fileBase}-clientes.xlsx`);
  }
  async function pdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc: any = new jsPDF();
    let y = pdfHeader(doc, "Relatório por cliente", `Período: ${label}   |   Valor total das saídas: ${fmtBRL(sum(list, "total_value"))}`);
    autoTable(doc, { ...PDF_TABLE, startY: y, head: [["Cliente", "Compras", "Valor total", "Valor médio", "Última compra"]],
      body: list.map((c) => [c.customer_name, c.purchases, fmtBRL(c.total_value), fmtBRL(avg(c)), fmtDate(c.last_purchase)]) });
    if (det && sel) {
      autoTable(doc, { ...PDF_TABLE, startY: doc.lastAutoTable.finalY + 10, head: [[`Compras de ${sel.customer_name}`, "Mercadoria", "Qtd.", "Preço", "Valor"]],
        body: det.map((d) => [`#${d.seq} ${fmtDate(d.created_at)}`, d.product_name, `${fmtQty(d.qty)} ${d.product_unit}`, fmtBRL(d.unit_price), fmtBRL(d.line_total)]) });
    }
    doc.save(`${fileBase}-clientes.pdf`);
  }

  const byMove: Record<string, any[]> = {};
  (det || []).forEach((d) => { (byMove[d.movement_id] = byMove[d.movement_id] || []).push(d); });
  const byProd: Record<string, any> = {};
  (det || []).forEach((d) => { const p = (byProd[d.product_code] = byProd[d.product_code] || { name: d.product_name, unit: d.product_unit, qty: 0, val: 0 }); p.qty += Number(d.qty); p.val += Math.round(Number(d.line_total) * 100); });

  return (
    <Card title="Compras por cliente (saídas registradas, sem estornadas; não representam pagamentos recebidos)"
      action={<div className="flex gap-2"><button className={btnS} onClick={excel} disabled={!list.length}>Excel</button><button className={btnS} onClick={pdf} disabled={!list.length}>PDF</button></div>}>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className={cx(inp, "max-w-xs")} placeholder="Buscar cliente (nome completo ou parte)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={cx(inp, "max-w-[14rem]")} value={prod} onChange={(e) => setProd(e.target.value)}>
          <option value="">Todas as mercadorias</option>
          {(products || []).map((p: any) => <option key={p.product_code} value={p.product_code}>{p.product_code} · {p.product_name}</option>)}
        </select>
      </div>
      {err && <Alert>{err}</Alert>}
      {!rows ? <div className="flex justify-center py-8"><Spinner /></div> : list.length === 0 ? <p className="py-4 text-center text-sm text-slate-400">Nenhuma compra com cliente identificado no período.</p> : (
        <>
          <div className="mb-3 text-sm text-slate-600">{list.length} cliente(s) · valor total <b>{fmtBRL(sum(list, "total_value"))}</b></div>
          <Table head={["Cliente", "Compras", "Valor total", "Valor médio", "Última compra", ""]}>
            {list.map((c) => (
              <tr key={c.customer_key} className={sel?.customer_key === c.customer_key ? "bg-orange-50" : ""}>
                <td className="px-3 py-2 font-medium">{c.customer_name}</td>
                <td className="px-3 py-2">{c.purchases}</td>
                <td className="px-3 py-2 font-semibold">{fmtBRL(c.total_value)}</td>
                <td className="px-3 py-2">{fmtBRL(avg(c))}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{fmtDate(c.last_purchase)}</td>
                <td className="px-3 py-2 text-right text-xs"><button className="text-brand-orange-text" onClick={() => open(c)}>Ver compras</button></td>
              </tr>
            ))}
          </Table>
        </>
      )}
      {sel && (
        <div className="mt-5 rounded-xl border border-slate-200 p-4">
          <h3 className="mb-3 text-sm font-semibold">Compras de {sel.customer_name}</h3>
          {!det ? <Spinner /> : (
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Mercadorias adquiridas</div>
                <ul className="space-y-1 text-sm">
                  {Object.values(byProd).map((p: any) => <li key={p.name} className="flex justify-between"><span>{p.name}</span><span>{fmtQty(p.qty)} {p.unit} · {fmtBRL(p.val / 100)}</span></li>)}
                </ul>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Compras (preço aplicado em cada saída)</div>
                <ul className="space-y-2 text-sm">
                  {Object.entries(byMove).map(([id, ls]) => (
                    <li key={id} className="rounded-lg bg-slate-50 p-2">
                      <div className="text-xs text-slate-500">#{ls[0].seq} · {fmtDate(ls[0].created_at)} · {ls[0].responsible}</div>
                      {ls.map((d, i) => <div key={i} className="flex justify-between"><span>{d.product_name} — {fmtQty(d.qty)} {d.product_unit} × {fmtBRL(d.unit_price)}</span><span>{fmtBRL(d.line_total)}</span></div>)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
