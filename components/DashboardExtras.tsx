"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Badge, Card, HBar, cx, inp } from "@/components/ui";
import { ACTION_LABELS, fmtBRL, fmtDate, fmtQty } from "@/lib/util";

export default function DashboardExtras() {
  const { isManager, canExit } = useAuth();
  const [days, setDays] = useState(30);
  const [top, setTop] = useState<any[]>([]);
  const [val, setVal] = useState<number | null>(null);
  const [adj, setAdj] = useState<any[]>([]);
  const [acts, setActs] = useState<any[]>([]);
  const [cust, setCust] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      const t = await supabase.rpc("top_exits", { p_days: days });
      setTop(t.data || []);
      if (canExit) { const v = await supabase.rpc("exits_value", { p_days: days }); setVal(v.error ? null : Number(v.data)); } else setVal(null);
      if (canExit) { const c = await supabase.rpc("top_customers", { p_days: days }); setCust(c.data || []); } else setCust([]);
      const a = await supabase.from("movements")
        .select("id,seq,notes,created_at,autor:profiles!movements_user_id_fkey(full_name),movement_items(products(name,unit),adjustment_items(previous_qty,counted_qty,delta))")
        .eq("type", "ajuste").order("seq", { ascending: false }).limit(5);
      setAdj(a.data || []);
      if (isManager) {
        const l = await supabase.from("activity_log").select("id,action,description,created_at,autor:profiles(full_name)").order("id", { ascending: false }).limit(8);
        setActs(l.data || []);
      }
    })();
  }, [days, isManager, canExit]);

  const one = (x: any) => (Array.isArray(x) ? x[0] : x);

  return (
    <div className="mt-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-600">Indicadores do período</h2>
        <select className={cx(inp, "w-auto py-1")} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option>
        </select>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {val !== null && (
          <Card title="Valor das saídas">
            <div className="text-2xl font-semibold">{fmtBRL(val)}</div>
            <p className="mt-1 text-xs text-slate-400">Preço de venda aplicado em cada saída; estornadas não entram.</p>
          </Card>
        )}
        <Card title="Mercadorias com mais saídas" className={val === null ? "lg:col-span-2" : ""}>
          <HBar color="bg-rose-500" items={top.map((x) => ({ label: x.product_name, value: x.move_count, text: `${fmtQty(x.qty)} ${x.product_unit} · ${x.move_count} saída(s)` }))} />
        </Card>
        {canExit && (
          <Card title="Clientes com mais compras" className="lg:col-span-1">
            <HBar items={[...cust].sort((a, b) => b.purchases - a.purchases).slice(0, 5).map((c) => ({ label: c.customer_name, value: c.purchases, text: `${c.purchases} compra(s)` }))} />
          </Card>
        )}
        {canExit && (
          <Card title="Clientes com maior valor de saídas" className="lg:col-span-1">
            <HBar color="bg-emerald-500" items={[...cust].sort((a, b) => Number(b.total_value) - Number(a.total_value)).slice(0, 5).map((c) => ({ label: c.customer_name, value: Number(c.total_value), text: fmtBRL(c.total_value) }))} />
          </Card>
        )}
        <Card title="Ajustes recentes">
          {adj.length === 0 ? <p className="text-sm text-slate-400">Nenhum ajuste de estoque.</p> : (
            <ul className="space-y-2 text-sm">
              {adj.map((m) => (
                <li key={m.id}>
                  <div className="flex items-center gap-2"><Badge tone="blue">Ajuste</Badge><span className="font-mono text-xs text-slate-400">#{m.seq}</span><span className="text-xs text-slate-400">{fmtDate(m.created_at)} · {m.autor?.full_name}</span></div>
                  <div className="text-xs text-slate-600">{(m.movement_items || []).map((i: any) => { const a = one(i.adjustment_items); return `${i.products?.name}: ${fmtQty(a?.previous_qty)} → ${fmtQty(a?.counted_qty)}`; }).join(" · ")}</div>
                  {m.notes && <div className="text-xs text-slate-400">{m.notes}</div>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {isManager && (
          <Card title="Atividades recentes" className="lg:col-span-3">
            <ul className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {acts.map((a) => (
                <li key={a.id} className="flex justify-between gap-3"><span className="truncate">{ACTION_LABELS[a.action] || a.action}{a.description ? ` — ${a.description}` : ""}</span><span className="whitespace-nowrap text-xs text-slate-400">{a.autor?.full_name || "sistema"} · {fmtDate(a.created_at)}</span></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
