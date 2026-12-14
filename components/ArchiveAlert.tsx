"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { fmtDate } from "@/lib/util";

// Aviso no dashboard (somente gerente): falha recente do arquivamento ou conclusão recente.
export default function ArchiveAlert() {
  const { isManager } = useAuth();
  const [run, setRun] = useState<any>(null);
  useEffect(() => {
    if (!isManager) return;
    supabase.from("archive_runs").select("status,started_at,finished_at,error").order("started_at", { ascending: false }).limit(1).maybeSingle().then(({ data }) => setRun(data));
  }, [isManager]);
  if (!isManager || !run) return null;
  const age = Date.now() - new Date(run.finished_at || run.started_at).getTime();
  if (run.status === "falhou" && age < 7 * 86400000)
    return <div className="mb-4"><Alert>O último arquivamento <b>falhou</b> em {fmtDate(run.started_at)}. Nenhum dado foi apagado. <Link className="underline" href="/armazenamento">Ver detalhes</Link></Alert></div>;
  if ((run.status === "backup_concluido" || run.status === "concluido") && age < 2 * 86400000)
    return <div className="mb-4"><Alert kind="ok">Arquivamento concluído em {fmtDate(run.finished_at || run.started_at)}. <Link className="underline" href="/armazenamento">Ver detalhes</Link></Alert></div>;
  return null;
}
