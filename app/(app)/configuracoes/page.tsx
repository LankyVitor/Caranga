"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Badge, Card, Field, PageTitle, btnP, inp } from "@/components/ui";
import LargeQtyCard from "@/components/LargeQtyCard";
import ExpiryDaysCard from "@/components/ExpiryDaysCard";
import DbUsage from "@/components/DbUsage";

export default function Configuracoes() {
  const { profile, email, isManager } = useAuth();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);

  async function change(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) { setMsg({ k: "err", m: "A senha deve ter pelo menos 8 caracteres." }); return; }
    if (pw !== pw2) { setMsg({ k: "err", m: "As senhas não conferem." }); return; }
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) setMsg({ k: "err", m: error.message }); else { setMsg({ k: "ok", m: "Senha alterada com sucesso." }); setPw(""); setPw2(""); }
  }

  return (
    <>
      <PageTitle title="Configurações" sub="Seus dados e segurança" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Meus dados">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-slate-500">Nome</dt><dd>{profile?.full_name}</dd></div>
            <div><dt className="text-xs text-slate-500">E-mail</dt><dd>{email}</dd></div>
            <div><dt className="text-xs text-slate-500">Perfil</dt><dd>{isManager ? "Gerente" : "Funcionário"}</dd></div>
            <div><dt className="text-xs text-slate-500">Permissão de registrar saídas</dt><dd>{profile?.can_register_exits || isManager ? <Badge tone="green">Liberada</Badge> : <Badge>Não liberada</Badge>}</dd></div>
          </dl>
        </Card>
        <Card title="Alterar senha">
          <form onSubmit={change} className="space-y-3">
            <Field label="Nova senha"><input className={inp} type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
            <Field label="Repita a nova senha"><input className={inp} type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></Field>
            {msg && <Alert kind={msg.k}>{msg.m}</Alert>}
            <button className={btnP}>Salvar senha</button>
          </form>
        </Card>
        {isManager && <LargeQtyCard />}
        {isManager && <ExpiryDaysCard />}
        {isManager && <DbUsage mode="card" />}
      </div>
    </>
  );
}
