"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Card, Field, btnP, inp } from "@/components/ui";

export default function ExpiryDaysCard() {
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  useEffect(() => {
    supabase.from("app_settings").select("value").eq("key", "expiry_warn_days").maybeSingle().then(({ data }) => setV(String(data?.value ?? 7)));
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("set_expiry_days", { p_days: parseInt(v) });
    setMsg(error ? { k: "err", m: error.message } : { k: "ok", m: "Prazo atualizado." });
  }
  return (
    <Card title="Alerta de validade">
      <form onSubmit={save} className="space-y-3">
        <Field label="Avisar lotes que vencem em até (dias)" hint="Aparece no dashboard e na tela de lotes.">
          <input className={inp} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} />
        </Field>
        {msg && <Alert kind={msg.k}>{msg.m}</Alert>}
        <button className={btnP}>Salvar prazo</button>
      </form>
    </Card>
  );
}
