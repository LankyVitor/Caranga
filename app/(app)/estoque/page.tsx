"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Alert, Badge, Card, PageTitle, Spinner, Table, cx, inp } from "@/components/ui";
import { fmtDate, fmtQty, stockStatus, typeLabel, typeTone } from "@/lib/util";

const dBR = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("pt-BR");

export default function Estoque() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [exp, setExp] = useState<Record<string, string>>({});
  const [recent, setRecent] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [f, setF] = useState("todos");
  const [sort, setSort] = useState("code");
  const [inactive, setInactive] = useState(false);

  useEffect(() => {
    (async () => {
      const [p, l, m] = await Promise.all([
        supabase.from("products").select("id,code,name,unit,category,current_stock,min_stock,active,track_lots,stock_controlled").order("code"),
        supabase.from("product_lots").select("product_id,expires_on").eq("archived", false).gt("remaining_qty", 0).not("expires_on", "is", null),
        supabase.from("movements").select("id,seq,type,created_at,reversed_at,autor:profiles!movements_user_id_fkey(full_name),movement_items(quantity,products(name,unit))")
          .order("seq", { ascending: false }).limit(5),
      ]);
      const next: Record<string, string> = {};
      (l.data || []).forEach((x: any) => { if (!next[x.product_id] || x.expires_on < next[x.product_id]) next[x.product_id] = x.expires_on; });
      setExp(next); setRecent(m.data || []); setRows(p.data || []);
    })();
  }, []);
  if (!rows) return <div className="flex justify-center py-20"><Spinner /></div>;

  const today = new Date().toLocaleDateString("sv-SE");
  const act = rows.filter((p) => p.active);
  const nLow = act.filter((p) => stockStatus(p).key === "baixo").length;
  const nZero = act.filter((p) => stockStatus(p).key === "zerado").length;
  const cats = Array.from(new Set(rows.map((p) => p.category).filter(Boolean))).sort() as string[];

  const list = rows
    .filter((p) => (inactive || p.active)
      && (!cat || p.category === cat)
      && (f === "todos" || stockStatus(p).key === f)
      && (!q || String(p.code) === q.trim() || p.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
      if (sort === "qty_asc") return (a.current_stock == null ? 1e15 : Number(a.current_stock)) - (b.current_stock == null ? 1e15 : Number(b.current_stock));
      if (sort === "qty_desc") return (b.current_stock == null ? -1 : Number(b.current_stock)) - (a.current_stock == null ? -1 : Number(a.current_stock));
      if (sort === "exp") {
        const x = exp[a.id] || "9999", y = exp[b.id] || "9999";
        return x === y ? a.code - b.code : x < y ? -1 : 1;
      }
      return a.code - b.code;
    });

  return (
    <>
      <PageTitle title="Estoque" sub="Saldo atual de todas as mercadorias" />
      {(nLow > 0 || nZero > 0) && <div className="mb-4"><Alert kind="warn">{nZero} sem estoque e {nLow} com estoque baixo (no limite mínimo ou abaixo).</Alert></div>}
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className={cx(inp, "max-w-xs")} placeholder="Buscar por nome ou código" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          <select className={cx(inp, "max-w-[11rem]")} value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className={cx(inp, "max-w-[10rem]")} value={f} onChange={(e) => setF(e.target.value)}>
            <option value="todos">Todas</option><option value="normal">Normal</option><option value="baixo">Estoque baixo</option><option value="zerado">Zerado</option><option value="nc">Estoque não controlado</option>
          </select>
          <select className={cx(inp, "max-w-[12rem]")} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="code">Ordenar: código</option><option value="name">Ordenar: nome</option><option value="qty_asc">Ordenar: menor quantidade</option><option value="qty_desc">Ordenar: maior quantidade</option><option value="exp">Ordenar: validade mais próxima</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativas</label>
        </div>
        <Table head={["Código", "Mercadoria", "Categoria", "Unid.", "Estoque atual", "Mínimo", "Validade", "Situação"]}>
          {list.map((p) => {
            const s = stockStatus(p);
            const e = exp[p.id];
            return (
              <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                <td className="px-3 py-2 font-mono">{p.code}</td>
                <td className="px-3 py-2 font-medium">{p.name}{!p.active && <span className="ml-2 text-xs text-slate-400">(inativa)</span>}</td>
                <td className="px-3 py-2 text-slate-500">{p.category || "—"}</td>
                <td className="px-3 py-2">{p.unit}</td>
                <td className="px-3 py-2 font-semibold">{p.stock_controlled ? fmtQty(p.current_stock) : <span className="text-xs font-normal italic text-slate-500">Estoque não controlado</span>}</td>
                <td className="px-3 py-2 text-slate-500">{p.stock_controlled ? fmtQty(p.min_stock) : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs">{e ? <span className={e < today ? "font-medium text-rose-600" : "text-slate-600"}>{dBR(e)}</span> : <span className="text-slate-300">—</span>}</td>
                <td className="px-3 py-2"><Badge tone={s.tone}>{s.label}</Badge></td>
              </tr>
            );
          })}
        </Table>
        {list.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhuma mercadoria encontrada.</p>}
      </Card>

      <Card title="Movimentações recentes" className="mt-5" action={<Link href="/historico" className="text-xs text-brand-orange-text">Histórico completo</Link>}>
        {recent.length === 0 ? <p className="text-sm text-slate-400">Nenhuma movimentação.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {recent.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="font-mono text-xs text-slate-400">#{m.seq}</span>
                <Badge tone={typeTone(m.type)}>{typeLabel(m.type)}</Badge>
                <span className="min-w-0 flex-1 truncate">{(m.movement_items || []).map((i: any) => `${i.products?.name} ${fmtQty(i.quantity)} ${i.products?.unit}`).join(", ")}</span>
                <span className="text-xs text-slate-400">{fmtDate(m.created_at)} · {m.autor?.full_name}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
