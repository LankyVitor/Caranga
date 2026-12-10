"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, PageTitle, btnP, btnS } from "@/components/ui";
import { fmtDate, typeLabel } from "@/lib/util";
import { brandSheet, fileBase } from "@/lib/exportBrand";

async function all(make: (a: number, b: number) => any) {
  const out: any[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await make(i, i + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
const one = (x: any) => (Array.isArray(x) ? x[0] : x);
const dt = (s: string | null) => (s ? fmtDate(s) : "");

const SETS: Record<string, { label: string; load: () => Promise<any[]> }> = {
  mercadorias: { label: "Mercadorias", load: async () => {
    const p = await all((a, b) => supabase.from("products").select("*").order("code").range(a, b));
    const pr = await all((a, b) => supabase.from("product_prices").select("product_id,sale_price").range(a, b));
    const m: any = {}; pr.forEach((x) => (m[x.product_id] = x.sale_price));
    return p.map((x) => ({ "Código": x.code, "Nome": x.name, "Unidade": x.unit, "Categoria": x.category, "Preço de venda": m[x.id], "Tipo de controle": x.stock_controlled ? "Estoque controlado" : "Estoque não controlado", "Estoque atual": x.stock_controlled ? x.current_stock : "Estoque não controlado", "Estoque mínimo": x.stock_controlled ? x.min_stock : "", "Controle de lotes": x.track_lots ? "sim" : "não", "Situação": x.active ? "ativa" : "inativa", "Cadastro": dt(x.created_at), "Observações": x.description }));
  } },
  movimentacoes: { label: "Movimentações (por item)", load: async () => {
    const ms = await all((a, b) => supabase.from("movements")
      .select("seq,id,type,created_at,notes,command,reversed_at,autor:profiles!movements_user_id_fkey(full_name),movement_customers(customer_name),movement_items(quantity,products(code,name,unit,stock_controlled),movement_item_values(unit_price,line_total),adjustment_items(previous_qty,counted_qty,delta),movement_item_lots(qty_delta,product_lots(lot_code)))")
      .order("seq").range(a, b));
    const rows: any[] = [];
    ms.forEach((m) => (m.movement_items || []).forEach((i: any) => {
      const v = one(i.movement_item_values), ad = one(i.adjustment_items);
      rows.push({ "Nº": m.seq, "Identificador": m.id, "Data": dt(m.created_at), "Tipo": typeLabel(m.type), "Responsável": m.autor?.full_name, "Cliente": m.type === "saida" ? (one(m.movement_customers)?.customer_name || "Cliente não identificado") : "", "Código": i.products?.code, "Tipo de controle": i.products?.stock_controlled === false ? "Estoque não controlado" : "Estoque controlado", "Mercadoria": i.products?.name, "Quantidade": i.quantity, "Unidade": i.products?.unit, "Antes (ajuste)": ad?.previous_qty, "Depois (ajuste)": ad?.counted_qty, "Preço unitário": v?.unit_price, "Valor do item": v?.line_total, "Lotes": (i.movement_item_lots || []).map((x: any) => `${one(x.product_lots)?.lot_code}(${x.qty_delta})`).join("; "), "Comando": m.command, "Observações/justificativa": m.notes, "Estornada em": dt(m.reversed_at) });
    }));
    return rows;
  } },
  lotes: { label: "Lotes", load: async () => (await all((a, b) => supabase.from("product_lots").select("*,products(code,name,unit)").order("created_at").range(a, b)))
    .map((l) => ({ "Código": l.products?.code, "Mercadoria": l.products?.name, "Lote": l.lot_code, "Recebido": l.received_qty, "Restante": l.remaining_qty, "Entrada": l.entry_date, "Fabricação": l.manufactured_on, "Validade": l.expires_on, "Arquivado": l.archived ? "sim" : "não", "Observações": l.notes })) },
  usuarios: { label: "Usuários", load: async () => {
    const { data, error } = await supabase.rpc("list_users"); if (error) throw error;
    return (data || []).map((u: any) => ({ "Nome": u.full_name, "E-mail": u.email, "Perfil": u.role, "Situação": u.status, "Pode registrar saídas": u.can_register_exits ? "sim" : "não", "Cadastro": dt(u.created_at) }));
  } },
  comunicados: { label: "Comunicados", load: async () => (await all((a, b) => supabase.from("announcements").select("*,autor:profiles(full_name)").order("created_at").range(a, b)))
    .map((x) => ({ "Título": x.title, "Conteúdo": x.body, "Prioridade": x.priority, "Destinatários": x.audience, "Fixado": x.pinned ? "sim" : "não", "Arquivado": x.archived ? "sim" : "não", "Publicado em": dt(x.created_at), "Autor": x.autor?.full_name })) },
  codigos: { label: "Códigos de cadastro (sem o código)", load: async () => (await all((a, b) => supabase.from("invite_codes").select("id,code_hint,role,note,uses,max_uses,expires_at,revoked_at,created_at,used_at").order("created_at").range(a, b)))
    .map((c) => ({ "Final do código": c.code_hint, "Função": c.role, "Observação": c.note, "Usos": c.uses, "Validade": dt(c.expires_at), "Revogado em": dt(c.revoked_at), "Criado em": dt(c.created_at), "Utilizado em": dt(c.used_at) })) },
  auditoria: { label: "Auditoria", load: async () => (await all((a, b) => supabase.from("activity_log").select("id,action,description,old_values,new_values,created_at,autor:profiles(full_name)").order("id").range(a, b)))
    .map((x) => ({ "Nº": x.id, "Data": dt(x.created_at), "Usuário": x.autor?.full_name, "Atividade": x.action, "Descrição": x.description, "Antes": x.old_values ? JSON.stringify(x.old_values) : "", "Depois": x.new_values ? JSON.stringify(x.new_values) : "" })) },
};

function toCSV(rows: any[]) {
  if (!rows.length) return "";
  const heads = Object.keys(rows[0]);
  const esc = (v: any) => { const s = v === null || v === undefined ? "" : String(v).replace(".", ",") === String(v) ? String(v) : (typeof v === "number" ? String(v).replace(".", ",") : String(v)); return `"${s.replace(/"/g, '""')}"`; };
  return "\uFEFF" + [heads.map(esc).join(";"), ...rows.map((r) => heads.map((h) => esc(r[h])).join(";"))].join("\r\n");
}
function download(name: string, blob: Blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export default function Exportar() {
  const { isManager } = useAuth();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  if (!isManager) return <Alert>Exportação disponível apenas para gerentes.</Alert>;
  const stamp = new Date().toLocaleDateString("sv-SE");

  async function csv(k: string) {
    setBusy(k); setMsg(null);
    try {
      const rows = await SETS[k].load();
      download(`${fileBase}-${k}-${stamp}.csv`, new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8" }));
      await supabase.rpc("log_export", { p_what: `${k} (CSV, ${rows.length} linhas)` });
      setMsg({ k: "ok", m: `${SETS[k].label}: ${rows.length} linha(s) exportada(s).` });
    } catch (e: any) { setMsg({ k: "err", m: e.message || "Falha ao exportar." }); }
    setBusy("");
  }
  async function excel() {
    setBusy("tudo"); setMsg(null);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      brandSheet(XLSX, wb, "Exportação completa de dados");
      let total = 0;
      for (const k of Object.keys(SETS)) {
        const rows = await SETS[k].load();
        total += rows.length;
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "(vazio)": "" }]), SETS[k].label.slice(0, 31));
      }
      XLSX.writeFile(wb, `${fileBase}-dados-${stamp}.xlsx`);
      await supabase.rpc("log_export", { p_what: `todos os dados (Excel, ${total} linhas)` });
      setMsg({ k: "ok", m: `Planilha gerada com ${total} linha(s) em ${Object.keys(SETS).length} abas.` });
    } catch (e: any) { setMsg({ k: "err", m: e.message || "Falha ao exportar." }); }
    setBusy("");
  }

  return (
    <>
      <PageTitle title="Exportar dados" sub="Cópias em planilha para guardar ou analisar" />
      <div className="mb-4"><Alert kind="warn">A exportação em planilha <b>não substitui o backup do banco de dados</b> (veja docs/BACKUP.md). Os arquivos contêm dados sensíveis: guarde com cuidado. Cada exportação fica registrada na auditoria.</Alert></div>
      {msg && <div className="mb-4"><Alert kind={msg.k}>{msg.m}</Alert></div>}
      <Card title="Tudo em uma planilha">
        <p className="mb-3 text-sm text-slate-500">Mercadorias, movimentações, lotes, usuários, comunicados, códigos (sem o código completo) e auditoria, uma aba para cada.</p>
        <button className={btnP} onClick={excel} disabled={!!busy}>{busy === "tudo" ? "Gerando..." : "Baixar Excel completo"}</button>
      </Card>
      <Card title="Arquivos CSV individuais" className="mt-5">
        <div className="flex flex-wrap gap-2">
          {Object.keys(SETS).map((k) => <button key={k} className={btnS} onClick={() => csv(k)} disabled={!!busy}>{busy === k ? "Gerando..." : SETS[k].label}</button>)}
        </div>
        <p className="mt-3 text-xs text-slate-400">CSV com separador “;” e acentos compatíveis com o Excel em português.</p>
      </Card>
    </>
  );
}
