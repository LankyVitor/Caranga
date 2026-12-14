"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, BarChart, Card, PageTitle, Spinner, Table } from "@/components/ui";
import DashboardExtras from "@/components/DashboardExtras";
import DbUsage from "@/components/DbUsage";
import ArchiveAlert from "@/components/ArchiveAlert";
import { fmtDate, fmtQty, relevant, typeLabel, typeTone } from "@/lib/util";

const one = (x: any) => (Array.isArray(x) ? x[0] : x);

export default function Dashboard() {
  const { profile, isManager, canExit } = useAuth();
  const [s, setS] = useState<any>(null);
  const [recent, setRecent] = useState<any[]>([]);
  const [low, setLow] = useState<any[]>([]);
  const [series, setSeries] = useState<any[]>([]);
  const [ann, setAnn] = useState<any[]>([]);
  const [lotsExp, setLotsExp] = useState<any[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - 13);
      const [a, b, c, d, e] = await Promise.all([
        supabase.rpc("dashboard_summary"),
        supabase.from("movements")
          .select("id,seq,type,created_at,reversed_at,autor:profiles!movements_user_id_fkey(full_name),movement_items(quantity,products(code,name,unit))" + (canExit ? ",movement_customers(customer_name)" : ""))
          .order("created_at", { ascending: false }).limit(8),
        supabase.from("products").select("code,name,unit,current_stock,min_stock").eq("active", true).eq("stock_controlled", true).order("code"),
        supabase.from("movements").select("type,created_at").is("reversed_at", null).in("type", ["entrada", "saida"]).gte("created_at", since.toISOString()),
        supabase.from("announcements").select("id,title,priority,pinned,audience,target_users,created_at").eq("archived", false)
          .order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(10),
      ]);
      if (a.error) { setErr(a.error.message); return; }
      setS(a.data);
      const st = await supabase.from("app_settings").select("value").eq("key", "expiry_warn_days").maybeSingle();
      const lim = new Date(Date.now() + Number(st.data?.value ?? 7) * 86400000).toLocaleDateString("sv-SE");
      const lx = await supabase.from("product_lots").select("lot_code,remaining_qty,expires_on,products(name,unit)")
        .eq("archived", false).gt("remaining_qty", 0).lte("expires_on", lim).order("expires_on").limit(8);
      setLotsExp(lx.data || []);
      setRecent(b.data || []);
      setLow((c.data || []).filter((p: any) => Number(p.current_stock) <= Number(p.min_stock)));
      const days: any[] = [];
      for (let i = 0; i < 14; i++) {
        const dt = new Date(since); dt.setDate(since.getDate() + i);
        days.push({ key: dt.toDateString(), label: `${dt.getDate()}/${dt.getMonth() + 1}`, a: 0, b: 0 });
      }
      (d.data || []).forEach((m: any) => {
        const k = new Date(m.created_at).toDateString();
        const day = days.find((x) => x.key === k);
        if (day) { if (m.type === "entrada") day.a++; else day.b++; }
      });
      setSeries(days);
      setAnn((e.data || []).filter((x: any) => relevant(x, profile as any)).slice(0, 3));
    })();
  }, [profile]);

  if (err) return <Alert>{err}</Alert>;
  if (!s) return <div className="flex justify-center py-20"><Spinner /></div>;

  const kpi = [
    { l: "Mercadorias ativas", v: s.products_total, t: "text-brand-navy" },
    { l: "Estoque controlado", v: s.controlled_total ?? 0, t: "text-brand-navy" },
    { l: "Estoque não controlado", v: s.uncontrolled_total ?? 0, t: "text-slate-500" },
    { l: "Estoque baixo", v: s.low_stock, t: "text-amber-600" },
    { l: "Sem estoque", v: s.zero_stock, t: "text-rose-600" },
    { l: "Lotes a vencer", v: s.expiring_soon ?? 0, t: "text-amber-600" },
    { l: "Lotes vencidos", v: s.expired ?? 0, t: "text-rose-600" },
    ...(isManager ? [
      { l: "Entradas (30 dias)", v: s.entries_30d, t: "text-emerald-600" },
      { l: "Saídas (30 dias)", v: s.exits_30d, t: "text-rose-600" },
    ] : []),
  ];

  return (
    <>
      <PageTitle title={`Olá, ${profile?.full_name.split(" ")[0]}`} sub="Resumo do estoque" />
      <DbUsage mode="alert" />
      <ArchiveAlert />
      {(s.low_stock > 0 || s.zero_stock > 0) && (
        <div className="mb-4"><Alert kind="warn">
          Atenção: {s.zero_stock} sem estoque e {s.low_stock} com estoque baixo. <Link className="underline" href="/estoque">Ver estoque</Link>
        </Alert></div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpi.map((k) => (
          <div key={k.l} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">{k.l}</div>
            <div className={`mt-1 text-2xl font-semibold ${k.t}`}>{k.v}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Movimentações (últimos 14 dias)" className="lg:col-span-2"><BarChart data={series} /></Card>
        <Card title="Comunicados" action={<Link href="/comunicados" className="text-xs text-brand-orange-text">Ver todos</Link>}>
          {ann.length === 0 ? <p className="text-sm text-slate-400">Nenhum comunicado.</p> : (
            <ul className="space-y-3">
              {ann.map((a) => (
                <li key={a.id} className="text-sm">
                  <div className="flex items-center gap-2">
                    {a.pinned && <Badge tone="indigo">Fixado</Badge>}
                    {a.priority !== "normal" && <Badge tone={a.priority === "urgente" ? "red" : "amber"}>{a.priority}</Badge>}
                  </div>
                  <div className="font-medium">{a.title}</div>
                  <div className="text-xs text-slate-400">{fmtDate(a.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Movimentações recentes" className="lg:col-span-2" action={<Link href="/historico" className="text-xs text-brand-orange-text">Histórico completo</Link>}>
          {recent.length === 0 ? <p className="text-sm text-slate-400">Nenhuma movimentação registrada ainda.</p> : (
            <Table head={canExit ? ["#", "Tipo", "Cliente", "Itens", "Responsável", "Quando"] : ["#", "Tipo", "Itens", "Responsável", "Quando"]}>
              {recent.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2 font-mono text-xs">{m.seq}</td>
                  <td className="px-3 py-2"><Badge tone={typeTone(m.type)}>{typeLabel(m.type)}</Badge></td>
                  {canExit && <td className="px-3 py-2 text-xs font-medium">{m.type === "saida" ? (one(m.movement_customers)?.customer_name || <span className="font-normal italic text-slate-400">Cliente não identificado</span>) : "—"}</td>}
                  <td className="px-3 py-2 text-xs">{(m.movement_items || []).map((i: any) => `${i.products?.name} ${fmtQty(i.quantity)} ${i.products?.unit}`).join(", ")}</td>
                  <td className="px-3 py-2 text-xs">{m.autor?.full_name}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{fmtDate(m.created_at)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        {lotsExp.length > 0 && (
          <Card title="Validade: vencidos e a vencer" action={<Link href="/lotes" className="text-xs text-brand-orange-text">Ver lotes</Link>}>
            <ul className="space-y-2 text-sm">
              {lotsExp.map((l, i) => {
                const vencido = l.expires_on < new Date().toLocaleDateString("sv-SE");
                return (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{l.products?.name} <span className="font-mono text-xs text-slate-400">{l.lot_code}</span></span>
                    <span className={vencido ? "text-rose-600" : "text-amber-600"}>{new Date(l.expires_on + "T00:00:00").toLocaleDateString("pt-BR")} · {fmtQty(l.remaining_qty)} {l.products?.unit}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        <Card title="Precisam de reposição">
          {low.length === 0 ? <p className="text-sm text-slate-400">Tudo em níveis normais.</p> : (
            <ul className="space-y-2 text-sm">
              {low.slice(0, 8).map((p) => (
                <li key={p.code} className="flex justify-between">
                  <span>{p.code} · {p.name}</span>
                  <span className={Number(p.current_stock) <= 0 ? "text-rose-600" : "text-amber-600"}>{fmtQty(p.current_stock)} {p.unit}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <DashboardExtras />
    </>
  );
}
