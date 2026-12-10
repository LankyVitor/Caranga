"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, Modal, PageTitle, Spinner, Table, btnP, btnS, cx, inp } from "@/components/ui";
import { UNITS, fmtBRL, fmtDate, fmtQty, parsePrice, stockStatus, typeLabel, typeTone, unitName, unitOption } from "@/lib/util";

const empty = { code: "", name: "", unit: "kg", category: "", min_stock: "0", description: "", price: "", controlled: true };
const num = (s: string) => Number(String(s).trim().replace(",", "."));

export default function Mercadorias() {
  const { isManager, canExit } = useAuth();
  const [rows, setRows] = useState<any[] | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [inactive, setInactive] = useState(false);
  const [fc, setFc] = useState("todas");
  const [form, setForm] = useState<any>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [hist, setHist] = useState<any>(null);
  const [lotM, setLotM] = useState<any>(null);
  const [ctlM, setCtlM] = useState<any>(null);

  const load = async () => {
    const { data } = await supabase.from("products").select("*").order("code");
    const pr = await supabase.from("product_prices").select("product_id,sale_price");
    const m: Record<string, number> = {};
    (pr.data || []).forEach((x: any) => { m[x.product_id] = Number(x.sale_price); });
    setPrices(m);
    setRows(data || []);
  };
  useEffect(() => { load(); }, []);
  if (!rows) return <div className="flex justify-center py-20"><Spinner /></div>;

  function openNew() {
    const next = rows!.reduce((m, p) => Math.max(m, p.code), 0) + 1;
    setEditId(null); setErr(""); setForm({ ...empty, code: String(next) });
  }
  function openEdit(p: any) {
    setEditId(p.id); setErr("");
    setForm({ code: String(p.code), name: p.name, unit: p.unit, category: p.category || "", min_stock: p.stock_controlled ? String(p.min_stock) : "", description: p.description || "",
      price: prices[p.id] != null ? String(prices[p.id]).replace(".", ",") : "", controlled: p.stock_controlled });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) { setErr("Informe o nome."); return; }
    const min = form.controlled ? num(form.min_stock || "0") : null;
    if (form.controlled && (isNaN(min as number) || (min as number) < 0)) { setErr("Estoque mínimo inválido."); return; }
    const code = parseInt(form.code);
    if (!editId && (!code || code < 1)) { setErr("Informe um código numérico maior que zero."); return; }
    const price = parsePrice(form.price);
    if (isNaN(price)) { setErr("Informe o preço de venda com até duas casas decimais (ex.: 50,00)."); return; }
    const res = await supabase.rpc("upsert_product", {
      p_id: editId, p_code: editId ? Number(form.code) : code, p_name: name, p_unit: form.unit,
      p_category: form.category.trim() || null, p_min: min, p_desc: form.description.trim() || null, p_price: price, p_controlled: form.controlled,
    });
    if (res.error) { setErr(res.error.code === "23505" ? "Já existe uma mercadoria com este código." : res.error.message); return; }
    setForm(null); load();
  }
  async function toggle(p: any) {
    if (!confirm(p.active ? `Desativar "${p.name}"? O histórico é preservado.` : `Reativar "${p.name}"?`)) return;
    await supabase.from("products").update({ active: !p.active }).eq("id", p.id);
    load();
  }
  async function history(p: any) {
    setHist({ p, rows: null });
    const { data } = await supabase.from("movement_items")
      .select("quantity,movements(seq,type,created_at,reversed_at,notes,autor:profiles!movements_user_id_fkey(full_name))")
      .eq("product_id", p.id);
    const sorted = (data || []).sort((a: any, b: any) => +new Date(b.movements.created_at) - +new Date(a.movements.created_at));
    setHist({ p, rows: sorted });
  }
  async function lotCtl(p: any) {
    if (p.track_lots) {
      if (!confirm(`Desativar o controle de lotes de "${p.name}"? Os lotes atuais serão arquivados (o histórico é mantido).`)) return;
      const { error } = await supabase.rpc("set_lot_control", { p_product: p.id, p_enable: false });
      if (error) alert(error.message);
      load(); return;
    }
    if (Number(p.current_stock) > 0) { setLotM({ p, code: "INICIAL", exp: "" }); return; }
    const { error } = await supabase.rpc("set_lot_control", { p_product: p.id, p_enable: true });
    if (error) alert(error.message);
    load();
  }
  async function enableLots(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("set_lot_control", { p_product: lotM.p.id, p_enable: true, p_lot_code: lotM.code || null, p_expires_on: lotM.exp || null });
    if (error) { alert(error.message); return; }
    setLotM(null); load();
  }
  async function changeControl(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const toControlled = !ctlM.p.stock_controlled;
    let initial = null, min = null;
    if (toControlled) {
      initial = num(ctlM.initial); min = num(ctlM.min);
      if (ctlM.initial.trim() === "" || isNaN(initial) || initial < 0) { setErr("Informe a quantidade inicial real."); return; }
      if (ctlM.min.trim() === "" || isNaN(min) || min < 0) { setErr("Informe o estoque mínimo."); return; }
    }
    const { error } = await supabase.rpc("set_stock_control", { p_product: ctlM.p.id, p_controlled: toControlled, p_initial: initial, p_min: min, p_reason: ctlM.reason || null });
    if (error) { setErr(error.message); return; }
    setCtlM(null); load();
  }

  const list = rows.filter((p) => (inactive || p.active)
    && (fc === "todas" || (fc === "controlada" ? p.stock_controlled : !p.stock_controlled))
    && (!q || String(p.code) === q.trim() || p.name.toLowerCase().includes(q.toLowerCase())));
  const unitLabel = unitName(form?.unit || "kg");

  return (
    <>
      <PageTitle title="Mercadorias" sub="Cadastro de produtos" action={isManager && <button className={btnP} onClick={openNew}>+ Nova mercadoria</button>} />
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <input className={cx(inp, "max-w-xs")} placeholder="Buscar por nome ou código" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={cx(inp, "max-w-[13rem]")} value={fc} onChange={(e) => setFc(e.target.value)}>
            <option value="todas">Todos os tipos de controle</option><option value="controlada">Estoque controlado</option><option value="nao">Estoque não controlado</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Mostrar inativas</label>
        </div>
        <Table head={canExit ? ["Cód.", "Nome", "Unid.", "Preço de venda", "Categoria", "Saldo", "Situação", ""] : ["Cód.", "Nome", "Unid.", "Categoria", "Saldo", "Situação", ""]}>
          {list.map((p) => {
            const s = stockStatus(p);
            return (
              <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                <td className="px-3 py-2 font-mono">{p.code}</td>
                <td className="px-3 py-2 font-medium">{p.name}{p.track_lots && <span className="ml-2"><Badge tone="indigo">Lotes</Badge></span>}</td>
                <td className="px-3 py-2">{p.unit}</td>
                {canExit && <td className="px-3 py-2">{prices[p.id] != null ? `${fmtBRL(prices[p.id])}/${p.unit}` : "—"}</td>}
                <td className="px-3 py-2 text-slate-500">{p.category || "—"}</td>
                <td className="px-3 py-2">{p.stock_controlled ? fmtQty(p.current_stock) : <span className="text-xs italic text-slate-500">Estoque não controlado</span>}</td>
                <td className="px-3 py-2">{p.active ? <Badge tone={s.tone}>{s.label}</Badge> : <Badge>Inativa</Badge>}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                  <button className="mr-3 text-brand-orange-text" onClick={() => history(p)}>Histórico</button>
                  {isManager && <>
                    <button className="mr-3 text-brand-orange-text" onClick={() => openEdit(p)}>Editar</button>
                    {p.stock_controlled && <button className="mr-3 text-brand-orange-text" onClick={() => lotCtl(p)}>{p.track_lots ? "Desativar lotes" : "Ativar lotes"}</button>}
                    <button className="text-rose-600" onClick={() => toggle(p)}>{p.active ? "Desativar" : "Reativar"}</button>
                  </>}
                </td>
              </tr>
            );
          })}
        </Table>
        {list.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhuma mercadoria cadastrada.</p>}
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title={editId ? "Editar mercadoria" : "Nova mercadoria"}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Código"><input className={inp} inputMode="numeric" value={form.code} disabled={!!editId} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "") })} /></Field>
              <div className="col-span-2"><Field label="Nome"><input className={inp} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Unidade de medida"><select className={inp} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>{UNITS.map((u) => <option key={u} value={u}>{unitOption(u)}</option>)}</select></Field>
              <Field label={`Preço de venda (R$ por ${unitLabel})`}><input className={inp} inputMode="decimal" placeholder="0,00" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></Field>
            </div>
            <Field label="Tipo de controle de estoque" hint={editId ? "Para mudar o tipo de controle use “Alterar tipo de controle” abaixo." : "Pode ser alterado depois pelo gerente."}>
              <select className={inp} value={form.controlled ? "c" : "n"} disabled={!!editId} onChange={(e) => setForm({ ...form, controlled: e.target.value === "c" })}>
                <option value="c">Estoque controlado</option><option value="n">Estoque não controlado</option>
              </select>
            </Field>
            {form.controlled ? (
              <Field label="Estoque mínimo"><input className={inp} inputMode="decimal" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} /></Field>
            ) : (
              <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">Estoque não controlado: não há saldo, estoque mínimo nem alertas, e as saídas nunca são bloqueadas por falta de saldo. Entradas e saídas continuam registradas, com preço e valores.</p>
            )}
            <Field label="Categoria"><input className={inp} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            <Field label="Descrição / observações"><textarea className={inp} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            {!editId && form.controlled && <p className="text-xs text-slate-400">O estoque começa em zero. Use uma ENTRADA para lançar o saldo inicial.</p>}
            <p className="text-xs text-slate-400">Alterações de preço valem só para saídas futuras; o histórico não muda.</p>
            {editId && (
              <button type="button" className={cx(btnS, "w-full")} onClick={() => { const p = rows.find((x) => x.id === editId); setForm(null); setErr(""); setCtlM({ p, initial: "", min: "", reason: "" }); }}>Alterar tipo de controle de estoque</button>
            )}
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setForm(null)}>Cancelar</button><button className={btnP}>Salvar</button></div>
          </form>
        )}
      </Modal>

      <Modal open={!!ctlM} onClose={() => setCtlM(null)} title={ctlM ? `Tipo de controle — ${ctlM.p.name}` : ""}>
        {ctlM && (
          <form onSubmit={changeControl} className="space-y-3">
            {ctlM.p.stock_controlled ? (
              <Alert kind="warn">
                A mercadoria passará a <b>Estoque não controlado</b>. O saldo atual ({fmtQty(ctlM.p.current_stock)} {ctlM.p.unit}) deixará de ser acompanhado, os alertas de estoque serão desativados e o controle de lotes (se houver) será arquivado. As movimentações anteriores são preservadas e o último saldo conhecido fica registrado na auditoria.
              </Alert>
            ) : (
              <>
                <Alert kind="warn">A mercadoria passará a <b>Estoque controlado</b>. Informe a quantidade inicial real: o sistema <b>não</b> usa as movimentações antigas para calcular o saldo.</Alert>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`Quantidade inicial real (${ctlM.p.unit})`}><input className={inp} inputMode="decimal" value={ctlM.initial} onChange={(e) => setCtlM({ ...ctlM, initial: e.target.value })} /></Field>
                  <Field label="Estoque mínimo"><input className={inp} inputMode="decimal" value={ctlM.min} onChange={(e) => setCtlM({ ...ctlM, min: e.target.value })} /></Field>
                </div>
              </>
            )}
            <Field label="Observação (opcional)"><input className={inp} value={ctlM.reason} onChange={(e) => setCtlM({ ...ctlM, reason: e.target.value })} /></Field>
            <p className="text-xs text-slate-400">Estornos de movimentações feitas antes desta mudança exigirão uma confirmação administrativa e não alterarão o saldo atual.</p>
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setCtlM(null)}>Cancelar</button><button className={btnP}>Confirmar alteração</button></div>
          </form>
        )}
      </Modal>

      <Modal open={!!hist} onClose={() => setHist(null)} title={hist ? `Histórico — ${hist.p.name}` : ""}>
        {hist && (
          <>
            <p className="mb-3 text-sm text-slate-500">Saldo atual: <b>{hist.p.stock_controlled ? `${fmtQty(hist.p.current_stock)} ${hist.p.unit}` : "Estoque não controlado"}</b> · Cadastrada em {fmtDate(hist.p.created_at)}</p>
            {!hist.rows ? <Spinner /> : hist.rows.length === 0 ? <p className="text-sm text-slate-400">Sem movimentações.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {hist.rows.map((r: any, i: number) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <Badge tone={typeTone(r.movements.type)}>{typeLabel(r.movements.type)}</Badge>
                      {r.movements.reversed_at && <span className="ml-2 text-xs text-amber-600">estornada</span>}
                      <div className="text-xs text-slate-400">#{r.movements.seq} · {fmtDate(r.movements.created_at)} · {r.movements.autor?.full_name}</div>
                    </div>
                    <b>{fmtQty(r.quantity)} {hist.p.unit}</b>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Modal>

      <Modal open={!!lotM} onClose={() => setLotM(null)} title={lotM ? `Ativar lotes — ${lotM.p.name}` : ""}>
        {lotM && (
          <form onSubmit={enableLots} className="space-y-3">
            <p className="text-sm text-slate-500">O estoque atual ({fmtQty(lotM.p.current_stock)} {lotM.p.unit}) será registrado em um lote inicial. Informe a validade, se souber.</p>
            <Field label="Identificação do lote inicial"><input className={inp} value={lotM.code} onChange={(e) => setLotM({ ...lotM, code: e.target.value })} /></Field>
            <Field label="Validade (opcional)"><input type="date" className={inp} value={lotM.exp} onChange={(e) => setLotM({ ...lotM, exp: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setLotM(null)}>Cancelar</button><button className={btnP}>Ativar</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
