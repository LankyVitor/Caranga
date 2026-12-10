"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Card, HBar, Spinner, Table, btnS, cx, inp } from "@/components/ui";
import { fmtBRL, fmtQty, periodRange } from "@/lib/util";
import { PDF_TABLE, brandSheet, fileBase, pdfHeader } from "@/lib/exportBrand";

export default function ValoresReport({ k, from, to, products, label }: any) {
  const [grain, setGrain] = useState("day");
  const [prod, setProd] = useState("");
  const [byProd, setByProd] = useState<any[] | null>(null);
  const [byPer, setByPer] = useState<any[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    let off = false;
    (async () => {
      setByProd(null); setErr("");
      const { from: f, to: t } = periodRange(k, from, to);
      const [a, b] = await Promise.all([
        supabase.rpc("report_values_by_product", { p_from: f.toISOString(), p_to: t.toISOString() }),
        supabase.rpc("report_values_by_period", { p_from: f.toISOString(), p_to: t.toISOString(), p_grain: grain, p_product_code: prod ? Number(prod) : null }),
      ]);
      if (off) return;
      if (a.error || b.error) { setErr((a.error || b.error)!.message); setByProd([]); return; }
      setByProd(a.data || []); setByPer(b.data || []);
    })();
    return () => { off = true; };
  }, [k, from, to, grain, prod]);

  const rowsP = (byProd || []).filter((x) => !prod || String(x.product_code) === prod);
  const cents = (a: any[], key: string) => a.reduce((s, x) => s + Math.round(Number(x[key]) * 100), 0) / 100;
  const total = cents(rowsP, "value_out");
  const periodLabel = (d: string) => {
    const dt = new Date(d + "T00:00:00");
    if (grain === "month") return dt.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    if (grain === "week") return "Semana de " + dt.toLocaleDateString("pt-BR");
    return dt.toLocaleDateString("pt-BR");
  };

  async function excel() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    brandSheet(XLSX, wb, "Relatório de valores das saídas", [["Período", label]]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsP.map((x) => ({
      "Código": x.product_code, "Mercadoria": x.product_name, "Unidade": x.product_unit,
      "Quantidade": Number(x.qty_out), "Valor das saídas (R$)": Number(x.value_out),
    }))), "Valor por mercadoria");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byPer.map((x) => ({
      "Período": periodLabel(x.period_start), "Saídas": x.move_count, "Valor (R$)": Number(x.value_out),
    }))), "Valor por período");
    XLSX.writeFile(wb, `${fileBase}-valores.xlsx`);
  }
  async function pdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc: any = new jsPDF();
    const y0 = pdfHeader(doc, "Relatório de valores das saídas", `Período: ${label}   |   Total: ${fmtBRL(total)}`);
    autoTable(doc, {
      ...PDF_TABLE, startY: y0,
      head: [["Cód.", "Mercadoria", "Unid.", "Quantidade", "Valor"]],
      body: rowsP.map((x) => [x.product_code, x.product_name, x.product_unit, fmtQty(x.qty_out), fmtBRL(x.value_out)]),
    });
    autoTable(doc, {
      ...PDF_TABLE, startY: doc.lastAutoTable.finalY + 10,
      head: [["Período", "Saídas", "Valor"]],
      body: byPer.map((x) => [periodLabel(x.period_start), x.move_count, fmtBRL(x.value_out)]),
    });
    doc.save(`${fileBase}-valores.pdf`);
  }

  return (
    <Card title="Valores das saídas (preço de venda aplicado em cada movimentação)"
      action={<div className="flex gap-2"><button className={btnS} onClick={excel} disabled={!byProd?.length}>Excel</button><button className={btnS} onClick={pdf} disabled={!byProd?.length}>PDF</button></div>}>
      <div className="mb-4 flex flex-wrap gap-2">
        <select className={cx(inp, "max-w-[12rem]")} value={prod} onChange={(e) => setProd(e.target.value)}>
          <option value="">Todas as mercadorias</option>
          {(products || []).map((p: any) => <option key={p.product_code} value={p.product_code}>{p.product_code} · {p.product_name}</option>)}
        </select>
        <select className={cx(inp, "max-w-[10rem]")} value={grain} onChange={(e) => setGrain(e.target.value)}>
          <option value="day">Por dia</option><option value="week">Por semana</option><option value="month">Por mês</option>
        </select>
      </div>
      {err && <Alert>{err}</Alert>}
      {!byProd ? <div className="flex justify-center py-8"><Spinner /></div> : (
        <div className="space-y-6">
          <div className="rounded-xl bg-brand-navy px-5 py-4 text-white">
            <div className="text-xs text-slate-300">Valor total das saídas no período{prod ? " (mercadoria filtrada)" : ""}</div>
            <div className="text-2xl font-semibold">{fmtBRL(total)}</div>
            <div className="text-xs text-slate-400">Saídas estornadas não entram na soma.</div>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-600">Valor movimentado por mercadoria</h3>
              <Table head={["Cód.", "Mercadoria", "Quantidade", "Valor"]}>
                {rowsP.map((x) => (
                  <tr key={x.product_code}>
                    <td className="px-3 py-2 font-mono">{x.product_code}</td>
                    <td className="px-3 py-2">{x.product_name}</td>
                    <td className="px-3 py-2">{fmtQty(x.qty_out)} {x.product_unit}</td>
                    <td className="px-3 py-2 font-semibold">{fmtBRL(x.value_out)}</td>
                  </tr>
                ))}
              </Table>
              {rowsP.length === 0 && <p className="py-4 text-center text-sm text-slate-400">Sem saídas no período.</p>}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-600">Valor de saídas {grain === "day" ? "por dia" : grain === "week" ? "por semana" : "por mês"}</h3>
              <HBar color="bg-emerald-500" items={byPer.map((x) => ({ label: periodLabel(x.period_start), value: Number(x.value_out), text: `${fmtBRL(x.value_out)} · ${x.move_count} saída(s)` }))} />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
