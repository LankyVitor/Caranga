"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Field, inp } from "@/components/ui";

export default function CustomerField({ value, onChange, label = "Identificação do cliente (opcional)" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<any[]>([]);
  const t = useRef<any>(null);
  useEffect(() => {
    if (!open) return;
    clearTimeout(t.current);
    t.current = setTimeout(async () => {
      const { data } = await supabase.rpc("suggest_customers", { p_q: value, p_limit: 8 });
      setList(data || []);
    }, 200);
    return () => clearTimeout(t.current);
  }, [value, open]);
  return (
    <div className="relative">
      <Field label={label} hint="Nome, apelido ou nome comercial. Não precisa estar cadastrado.">
        <input className={inp} value={value} maxLength={120} autoComplete="off" placeholder="Ex.: Restaurante do João"
          onChange={(e) => onChange(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      </Field>
      {open && list.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {list.map((c) => (
            <li key={c.customer_name}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(c.customer_name); setOpen(false); }}
                className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100">
                <span>{c.customer_name}</span><span className="text-xs text-slate-400">{c.uses} compra(s)</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
