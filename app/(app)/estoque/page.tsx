"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Badge, Card, PageTitle, Spinner, Table, cx, inp } from "@/components/ui";
import { fmtQty, stockStatus } from "@/lib/util";

export default function Estoque() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState("todos");
  const [inactive, setInactive] = useState(false);

  useEffect(() => {
    supabase.from("products").select("id,code,name,unit,category,current_stock,min_stock,active").order("code").then(({ data }) => setRows(data || []));
  }, []);
  if (!rows) return <div className="flex justify-center py-20"><Spinner /></div>;

  const act = rows.filter((p) => p.active);
  const nLow = act.filter((p) => stockStatus(p).key === "baixo").length;
  const nZero = act.filter((p) => stockStatus(p).key === "zerado").length;
  const list = rows.filter((p) => (inactive || p.active)
    && (f === "todos" || stockStatus(p).key === f)
    && (!q || String(p.code) === q.trim() || p.name.toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <PageTitle title="Estoque" sub="Saldo atual de todas as mercadorias" />
      {(nLow > 0 || nZero > 0) && <div className="mb-4"><Alert kind="warn">{nZero} sem estoque e {nLow} com estoque baixo (no limite mínimo ou abaixo).</Alert></div>}
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className={cx(inp, "max-w-xs")} placeholder="Buscar por nome ou código" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={cx(inp, "max-w-[10rem]")} value={f} onChange={(e) => setF(e.target.value)}>
            <option value="todos">Todas</option><option value="normal">Normal</option><option value="baixo">Estoque baixo</option><option value="zerado">Zerado</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativas</label>
        </div>
        <Table head={["Código", "Mercadoria", "Unidade", "Estoque atual", "Mínimo", "Situação"]}>
          {list.map((p) => {
            const s = stockStatus(p);
            return (
              <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                <td className="px-3 py-2 font-mono">{p.code}</td>
                <td className="px-3 py-2 font-medium">{p.name}{!p.active && <span className="ml-2 text-xs text-slate-400">(inativa)</span>}</td>
                <td className="px-3 py-2">{p.unit}</td>
                <td className="px-3 py-2 font-semibold">{fmtQty(p.current_stock)}</td>
                <td className="px-3 py-2 text-slate-500">{fmtQty(p.min_stock)}</td>
                <td className="px-3 py-2"><Badge tone={s.tone}>{s.label}</Badge></td>
              </tr>
            );
          })}
        </Table>
        {list.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhuma mercadoria encontrada.</p>}
      </Card>
    </>
  );
}
