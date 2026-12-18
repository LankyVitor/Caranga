"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Card, cx } from "@/components/ui";

const mb = (b: number) => (b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// mode "card": cartão fixo em Configurações. mode "alert": aviso no dashboard, só aparece a partir de 60% do limite.
export default function DbUsage({ mode }: { mode: "card" | "alert" }) {
  const { isManager } = useAuth();
  const [u, setU] = useState<any>(null);
  useEffect(() => {
    if (!isManager) return;
    supabase.rpc("database_usage").then(({ data }) => setU(data || null));
  }, [isManager]);
  if (!isManager || !u) return null;

  const pct = Number(u.percent);
  const level = pct >= 80 ? "red" : pct >= 60 ? "amber" : "green";
  const bar = level === "red" ? "bg-rose-500" : level === "amber" ? "bg-amber-500" : "bg-emerald-500";
  const msg =
    level === "red"
      ? "A cota do banco está perto do limite. Ultrapassá-la pode levar o Supabase a restringir o projeto (uso justo). Exporte os dados e rode o arquivamento agora."
      : level === "amber"
      ? "A cota do banco passou de 60%. Exporte o Excel completo, rode o arquivamento ou considere um plano maior."
      : `Uso normal da cota do banco (${mb(u.limit_bytes)} MB). Detalhes na tela Armazenamento.`;

  if (mode === "alert") {
    if (level === "green") return null;
    return (
      <div className="mb-4">
        <Alert kind={level === "red" ? "err" : "warn"}>
          <b>Espaço do banco de dados: {pct.toLocaleString("pt-BR")}% usado</b> ({mb(u.db_bytes)} de {mb(u.limit_bytes)} MB). {msg}
        </Alert>
      </div>
    );
  }
  return (
    <Card title="Cota do banco de dados">
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span><b className="text-lg">{pct.toLocaleString("pt-BR")}%</b> usado</span>
        <span className="text-slate-500">{mb(u.db_bytes)} MB de {mb(u.limit_bytes)} MB</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
        <div className={cx("h-3 rounded-full", bar)} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
      </div>
      <p className="mt-3 text-xs text-slate-600">{msg}</p>
      <p className="mt-1 text-xs text-slate-400">Dados do sistema: {mb(u.app_bytes)} MB. O restante é a base interna do Supabase. O alerta aparece no dashboard a partir de 60%.</p>
    </Card>
  );
}
