"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, HBar, PageTitle, Spinner, Table, btnS, cx, inp } from "@/components/ui";
import PeriodPicker from "@/components/PeriodPicker";
import ValoresReport from "@/components/ValoresReport";
import CustomerReport from "@/components/CustomerReport";
import { PDF_TABLE, brandSheet, fileBase, pdfHeader } from "@/lib/exportBrand";
import { fmtQty, periodRange } from "@/lib/util";

export default function Relatorios() {
  const { isManager } = useAuth();
  const [k, setK] = useState("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const [ctl, setCtl] = useState("todas");

  const load = useCallback(async () => {
    setRows(null); setErr("");
    const { from: f, to: t } = periodRange(k, from, to);
    const { data, error } = await supabase.rpc("report_by_product", { p_from: f.toISOString(), p_to: t.toISOString() });
    if (error) { setErr(error.message); setRows([]); return; }
    setRows(data || []);
  }, [k, from, to]);
  useEffect(() => { if (isManager) load(); }, [load, isManager]);

  if (!isManager) return <Alert>Relatórios disponíveis apenas para gerentes.</Alert>;

  const label = PERIOD_LABEL(k, from, to);
  const fr = (rows || []).filter((x) => ctl === "todas" || (ctl === "controlada" ? x.balance != null : x.balance == null));
  const flat = fr.map((r) => ({
    "Código": r.product_code, "Mercadoria": r.product_name, "Unidade": r.product_unit,
    "Total de entradas": Number(r.total_in), "Total de saídas": Number(r.total_out),
    "Tipo de controle": r.balance == null ? "Estoque não controlado" : "Estoque controlado", "Saldo atual": r.balance == null ? "Estoque não controlado" : Number(r.balance), "Movimentações": r.move_count,
  }));

  async function excel() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(flat);
    const wb = XLSX.utils.book_new();
    brandSheet(XLSX, wb, "Relatório de mercadorias", [["Período", label]]);
    XLSX.utils.book_append_sheet(wb, ws, "Mercadorias");
    XLSX.writeFile(wb, `${fileBase}-mercadorias.xlsx`);
  }
  async function pdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc = new jsPDF();
    const y0 = pdfHeader(doc, "Relatório de mercadorias", `Período: ${label}`);
    autoTable(doc, {
      ...PDF_TABLE, startY: y0,
      head: [["Cód.", "Mercadoria", "Unid.", "Entradas", "Saídas", "Saldo", "Mov."]],
      body: fr.map((r) => [r.product_code, r.product_name, r.product_unit, fmtQty(r.total_in), fmtQty(r.total_out), r.balance == null ? "Não controlado" : fmtQty(r.balance), r.move_count]),
    });
    doc.save(`${fileBase}-mercadorias.pdf`);
  }

  const r = fr;
  const top = (key: string, n = 6) => [...r].sort((a, b) => Number(b[key]) - Number(a[key])).filter((x) => Number(x[key]) > 0).slice(0, n);

  return (
    <>
      <PageTitle title="Relatórios" sub="Calculados com os dados reais de movimentação (estornos desconsiderados)"
        action={<div className="flex gap-2"><button className={btnS} onClick={excel} disabled={!rows?.length}>Exportar Excel</button><button className={btnS} onClick={pdf} disabled={!rows?.length}>Exportar PDF</button></div>} />
      <div className="mb-4 flex flex-wrap gap-2"><PeriodPicker k={k} setK={setK} from={from} setFrom={setFrom} to={to} setTo={setTo} />
        <select className={cx(inp, "max-w-[13rem]")} value={ctl} onChange={(e) => setCtl(e.target.value)}><option value="todas">Todos os tipos de controle</option><option value="controlada">Estoque controlado</option><option value="nao">Estoque não controlado</option></select></div>
      {err && <Alert>{err}</Alert>}
      {!rows ? <div className="flex justify-center py-20"><Spinner /></div> : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Mais movimentadas"><HBar items={top("move_count").map((x) => ({ label: x.product_name, value: x.move_count, text: `${x.move_count} mov.` }))} /></Card>
            <Card title="Maior saída"><HBar color="bg-rose-500" items={top("total_out").map((x) => ({ label: x.product_name, value: Number(x.total_out), text: `${fmtQty(x.total_out)} ${x.product_unit}` }))} /></Card>
            <Card title="Maior entrada"><HBar color="bg-emerald-500" items={top("total_in").map((x) => ({ label: x.product_name, value: Number(x.total_in), text: `${fmtQty(x.total_in)} ${x.product_unit}` }))} /></Card>
          </div>
          <Card title={`Totais por mercadoria — ${label}`} action={<Link href="/historico" className="text-xs text-brand-orange-text">Histórico do período</Link>}>
            <Table head={["Cód.", "Mercadoria", "Unid.", "Entradas", "Saídas", "Saldo atual", "Mov."]}>
              {r.map((x) => (
                <tr key={x.product_code}>
                  <td className="px-3 py-2 font-mono">{x.product_code}</td>
                  <td className="px-3 py-2 font-medium">{x.product_name}</td>
                  <td className="px-3 py-2">{x.product_unit}</td>
                  <td className="px-3 py-2 text-emerald-700">{fmtQty(x.total_in)}</td>
                  <td className="px-3 py-2 text-rose-700">{fmtQty(x.total_out)}</td>
                  <td className="px-3 py-2 font-semibold">{x.balance == null ? <span className="text-xs font-normal italic text-slate-500">Estoque não controlado</span> : fmtQty(x.balance)}</td>
                  <td className="px-3 py-2">{x.move_count}</td>
                </tr>
              ))}
            </Table>
            {r.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Sem mercadorias cadastradas.</p>}
          </Card>
          <ValoresReport k={k} from={from} to={to} products={r} label={label} />
          <CustomerReport k={k} from={from} to={to} products={r} label={label} />
        </div>
      )}
    </>
  );
}

function PERIOD_LABEL(k: string, from: string, to: string) {
  const { from: f, to: t } = periodRange(k, from, to);
  const d = (x: Date) => x.toLocaleDateString("pt-BR");
  return `${d(f)} a ${d(new Date(t.getTime() - 1))}`;
}
