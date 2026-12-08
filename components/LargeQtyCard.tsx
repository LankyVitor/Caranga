"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Card, Field, btnP, inp } from "@/components/ui";

export default function LargeQtyCard() {
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  useEffect(() => {
    supabase.from("app_settings").select("value").eq("key", "large_qty").maybeSingle().then(({ data }) => setV(String(data?.value ?? 100)));
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(v.replace(",", "."));
    const { error } = await supabase.rpc("set_large_qty", { p_value: n });
    setMsg(error ? { k: "err", m: error.message } : { k: "ok", m: "Limite atualizado." });
  }
  return (
    <Card title="Confirmação de quantidades grandes">
      <form onSubmit={save} className="space-y-3">
        <Field label="Exigir confirmação extra a partir de (quantidade por item)" hint="Vale para entradas e saídas, na unidade de cada mercadoria.">
          <input className={inp} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} />
        </Field>
        {msg && <Alert kind={msg.k}>{msg.m}</Alert>}
        <button className={btnP}>Salvar limite</button>
      </form>
    </Card>
  );
}
