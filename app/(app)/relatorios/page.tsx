"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, HBar, PageTitle, Spinner, Table, btnS, cx } from "@/components/ui";
import PeriodPicker from "@/components/PeriodPicker";
import ValoresReport from "@/components/ValoresReport";
import { fmtQty, periodRange } from "@/lib/util";

export default function Relatorios() {
  const { isManager } = useAuth();
  const [k, setK] = useState("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");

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
  const flat = (rows || []).map((r) => ({
    "Código": r.product_code, "Mercadoria": r.product_name, "Unidade": r.product_unit,
    "Total de entradas": Number(r.total_in), "Total de saídas": Number(r.total_out),
    "Saldo atual": Number(r.balance), "Movimentações": r.move_count,
  }));

  async function excel() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(flat);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Relatório");
    XLSX.writeFile(wb, "relatorio-estoque.xlsx");
  }
  async function pdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc = new jsPDF();
    doc.setFontSize(14); doc.text("Relatório de estoque", 14, 16);
    doc.setFontSize(10); doc.text(`Período: ${label}`, 14, 23);
    autoTable(doc, {
      startY: 28,
      head: [["Cód.", "Mercadoria", "Unid.", "Entradas", "Saídas", "Saldo", "Mov."]],
      body: (rows || []).map((r) => [r.product_code, r.product_name, r.product_unit, fmtQty(r.total_in), fmtQty(r.total_out), fmtQty(r.balance), r.move_count]),
      styles: { fontSize: 9 },
    });
    doc.save("relatorio-estoque.pdf");
  }

  const r = rows || [];
  const top = (key: string, n = 6) => [...r].sort((a, b) => Number(b[key]) - Number(a[key])).filter((x) => Number(x[key]) > 0).slice(0, n);

  return (
    <>
      <PageTitle title="Relatórios" sub="Calculados com os dados reais de movimentação (estornos desconsiderados)"
        action={<div className="flex gap-2"><button className={btnS} onClick={excel} disabled={!rows?.length}>Exportar Excel</button><button className={btnS} onClick={pdf} disabled={!rows?.length}>Exportar PDF</button></div>} />
      <div className="mb-4 flex flex-wrap gap-2"><PeriodPicker k={k} setK={setK} from={from} setFrom={setFrom} to={to} setTo={setTo} /></div>
      {err && <Alert>{err}</Alert>}
      {!rows ? <div className="flex justify-center py-20"><Spinner /></div> : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Mais movimentadas"><HBar items={top("move_count").map((x) => ({ label: x.product_name, value: x.move_count, text: `${x.move_count} mov.` }))} /></Card>
            <Card title="Maior saída"><HBar color="bg-rose-500" items={top("total_out").map((x) => ({ label: x.product_name, value: Number(x.total_out), text: `${fmtQty(x.total_out)} ${x.product_unit}` }))} /></Card>
            <Card title="Maior entrada"><HBar color="bg-emerald-500" items={top("total_in").map((x) => ({ label: x.product_name, value: Number(x.total_in), text: `${fmtQty(x.total_in)} ${x.product_unit}` }))} /></Card>
          </div>
          <Card title={`Totais por mercadoria — ${label}`} action={<Link href="/historico" className="text-xs text-indigo-600">Histórico do período</Link>}>
            <Table head={["Cód.", "Mercadoria", "Unid.", "Entradas", "Saídas", "Saldo atual", "Mov."]}>
              {r.map((x) => (
                <tr key={x.product_code}>
                  <td className="px-3 py-2 font-mono">{x.product_code}</td>
                  <td className="px-3 py-2 font-medium">{x.product_name}</td>
                  <td className="px-3 py-2">{x.product_unit}</td>
                  <td className="px-3 py-2 text-emerald-700">{fmtQty(x.total_in)}</td>
                  <td className="px-3 py-2 text-rose-700">{fmtQty(x.total_out)}</td>
                  <td className="px-3 py-2 font-semibold">{fmtQty(x.balance)}</td>
                  <td className="px-3 py-2">{x.move_count}</td>
                </tr>
              ))}
            </Table>
            {r.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Sem mercadorias cadastradas.</p>}
          </Card>
          <ValoresReport k={k} from={from} to={to} products={r} label={label} />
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
