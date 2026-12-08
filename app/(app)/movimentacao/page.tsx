"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, Field, PageTitle, Table, btnP, btnS, cx, inp } from "@/components/ui";
import { fmtBRL, fmtQty } from "@/lib/util";

export default function Movimentacao() {
  const { isManager, canExit } = useAuth();
  const canIn = isManager;
  const [type, setType] = useState<"entrada" | "saida">("saida");
  const [cmd, setCmd] = useState("");
  const [notes, setNotes] = useState("");
  const [prev, setPrev] = useState<any>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [okLarge, setOkLarge] = useState(false);
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  const [prods, setProds] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => { setType(canIn ? "entrada" : "saida"); }, [canIn]);
  const loadProds = useCallback(async () => {
    const { data } = await supabase.from("products").select("code,name,unit,current_stock").eq("active", true).order("code");
    setProds(data || []);
  }, []);
  useEffect(() => { loadProds(); }, [loadProds]);

  function change(v: string) { setCmd(v); setPrev(null); setMsg(null); }
  function add(code: number) {
    const base = cmd.trim();
    change((base && !base.endsWith("+") ? base + "+" : base) + code + "*");
    ref.current?.focus();
  }

  async function conferir(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc("preview_movement", { p_command: cmd, p_type: type });
    setBusy(false);
    if (error) { setMsg({ k: "err", m: error.message }); return; }
    setPrev(data); setOkLarge(false); setKey(crypto.randomUUID());
  }

  async function confirmar() {
    if (!prev?.ok) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("register_movement", { p_command: cmd, p_type: type, p_notes: notes || null, p_key: key, p_confirm_large: !!prev.has_large && okLarge });
    setBusy(false);
    if (error) { setMsg({ k: "err", m: error.message }); setPrev(null); return; }
    setMsg({ k: "ok", m: `Movimentação nº ${data.seq} registrada${data.duplicate ? " (já havia sido registrada)" : ""}.${data.total != null ? ` Valor total: ${fmtBRL(data.total)}.` : ""}` });
    setCmd(""); setNotes(""); setPrev(null);
    loadProds(); ref.current?.focus();
  }

  if (!canIn && !canExit) return <Alert>Você não tem permissão para registrar movimentações.</Alert>;

  const list = prods.filter((p) => !q || String(p.code) === q.trim() || p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageTitle title="Movimentação rápida" sub="Digite CÓDIGO*QUANTIDADE e some vários itens com +. Exemplo: 1*5+2*3+3*2" />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="mb-4 grid grid-cols-2 gap-2">
              {(["entrada", "saida"] as const).map((t) => {
                const allowed = t === "entrada" ? canIn : canExit;
                return (
                  <button key={t} disabled={!allowed} onClick={() => { setType(t); setPrev(null); setMsg(null); }}
                    className={cx("rounded-lg border py-3 text-sm font-semibold disabled:opacity-40",
                      type === t ? (t === "entrada" ? "border-emerald-600 bg-emerald-600 text-white" : "border-rose-600 bg-rose-600 text-white") : "border-slate-300 bg-white text-slate-600")}>
                    {t === "entrada" ? "Entrada" : "Saída"}
                  </button>
                );
              })}
            </div>
            <form onSubmit={conferir} className="space-y-3">
              <input ref={ref} className={cx(inp, "py-4 font-mono text-xl")} value={cmd} onChange={(e) => change(e.target.value)}
                placeholder="1*5+2*3+3*2" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} />
              <div className="grid grid-cols-4 gap-2">
                {["*", "+", ",", "⌫"].map((k) => (
                  <button type="button" key={k} className={cx(btnS, "py-3 text-lg")}
                    onClick={() => change(k === "⌫" ? cmd.slice(0, -1) : cmd + k)}>{k}</button>
                ))}
              </div>
              <Field label="Observações (opcional)"><input className={inp} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} /></Field>
              <button className={cx(btnP, "w-full py-3")} disabled={busy || !cmd.trim()}>Conferir</button>
            </form>
          </Card>

          {msg && <Alert kind={msg.k}>{msg.m}</Alert>}

          {prev && (
            <Card title={`Conferência — ${type === "entrada" ? "Entrada" : "Saída"}`}>
              {prev.items?.length > 0 && (
                <Table head={type === "saida" ? ["Cód.", "Mercadoria", "Quantidade", "Preço unit.", "Valor", "Estoque atual", "Estoque após"] : ["Cód.", "Mercadoria", "Quantidade", "Estoque atual", "Estoque após"]}>
                  {prev.items.map((i: any) => (
                    <tr key={i.code}>
                      <td className="px-3 py-2 font-mono">{i.code}</td>
                      <td className="px-3 py-2">{i.name || "—"}</td>
                      <td className="px-3 py-2 font-medium">{fmtQty(i.quantity)} {i.unit}</td>
                      {type === "saida" && <><td className="px-3 py-2">{fmtBRL(i.unit_price)}</td><td className="px-3 py-2 font-semibold">{fmtBRL(i.line_total)}</td></>}
                      <td className="px-3 py-2">{i.current_stock != null ? fmtQty(i.current_stock) : "—"}</td>
                      <td className="px-3 py-2">{i.new_stock != null ? fmtQty(i.new_stock) : "—"}</td>
                    </tr>
                  ))}
                </Table>
              )}
              {type === "saida" && prev.total != null && (
                <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-white"><span className="text-sm">Valor total da saída</span><b className="text-xl">{fmtBRL(prev.total)}</b></div>
              )}
              {prev.has_large && (
                <div className="mt-3 space-y-2">
                  <Alert kind="warn">Há quantidade grande nesta operação (a partir de {fmtQty(prev.large_threshold)} por item). Confira os números antes de continuar.</Alert>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={okLarge} onChange={(e) => setOkLarge(e.target.checked)} /> Confirmo que as quantidades estão corretas</label>
                </div>
              )}
              {prev.errors?.length > 0 && (
                <div className="mt-3 space-y-2">{prev.errors.map((e: string, i: number) => <Alert key={i}>{e}</Alert>)}</div>
              )}
              <div className="mt-4 flex gap-2">
                <button className={cx(btnP, "flex-1 py-3")} disabled={!prev.ok || busy || (prev.has_large && !okLarge)} onClick={confirmar}>
                  {busy ? "Registrando..." : "Confirmar e registrar"}
                </button>
                <button className={btnS} onClick={() => setPrev(null)}>Cancelar</button>
              </div>
            </Card>
          )}
        </div>

        <Card title="Códigos das mercadorias">
          <input className={cx(inp, "mb-3")} placeholder="Buscar código ou nome" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {list.map((p) => (
              <li key={p.code}>
                <button type="button" onClick={() => add(p.code)} className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-100">
                  <span><b className="font-mono">{p.code}</b> · {p.name}</span>
                  <span className="text-xs text-slate-400">{fmtQty(p.current_stock)} {p.unit}</span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="text-sm text-slate-400">Nada encontrado.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
