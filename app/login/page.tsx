"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Alert, Field, btnP, cx, inp } from "@/components/ui";
import Logo from "@/components/Logo";
import { BRAND } from "@/lib/brand";

export default function Login() {
  const r = useRouter();
  const { profile, loading, refresh } = useAuth();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ k: "err" | "ok"; m: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!loading && profile) r.replace("/dashboard"); }, [loading, profile, r]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setMsg({ k: "err", m: "E-mail ou senha incorretos." });
      else { await supabase.rpc("log_login"); await refresh(); r.replace("/dashboard"); }
    } else {
      if (!name.trim()) { setMsg({ k: "err", m: "Informe seu nome." }); setBusy(false); return; }
      if (password.length < 8) { setMsg({ k: "err", m: "A senha deve ter pelo menos 8 caracteres." }); setBusy(false); return; }
      if (code.trim()) {
        const { data } = await supabase.rpc("validate_invite_code", { p_code: code });
        if (!data) { setMsg({ k: "err", m: "Código inválido, expirado ou já utilizado." }); setBusy(false); return; }
      }
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: name.trim(), invite_code: code } },
      });
      if (error) {
        setMsg({ k: "err", m: error.message.includes("Database error") ? "Cadastro não autorizado. Verifique o código de autorização." : error.message });
      } else if (data.session) { await supabase.rpc("log_login"); await refresh(); r.replace("/dashboard"); }
      else setMsg({ k: "ok", m: "Conta criada! Confirme seu e-mail pelo link enviado e depois faça login." });
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-navy to-brand-navy-light p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-5 flex flex-col items-center text-center">
          <Logo size={120} />
          <h1 className="mt-3 text-xl font-bold text-brand-navy">{BRAND.name}</h1>
          <p className="text-sm text-slate-500">{BRAND.subtitle}</p>
        </div>
        <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm">
          {(["in", "up"] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setMsg(null); }}
              className={cx("rounded-md py-1.5 font-medium", mode === m ? "bg-white shadow-sm" : "text-slate-500")}>
              {m === "in" ? "Entrar" : "Criar conta"}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === "up" && <Field label="Nome"><input className={inp} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></Field>}
          <Field label="E-mail"><input className={inp} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
          <Field label="Senha" hint={mode === "up" ? "Mínimo de 8 caracteres" : undefined}>
            <input className={inp} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} required />
          </Field>
          {mode === "up" && (
            <Field label="Código de autorização" hint="Fornecido pelo gerente (formato XXXX-XXXX-XXXX)">
              <input className={cx(inp, "font-mono uppercase tracking-wider")} value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" />
            </Field>
          )}
          {msg && <Alert kind={msg.k}>{msg.m}</Alert>}
          <button className={cx(btnP, "w-full")} disabled={busy}>{busy ? "Aguarde..." : mode === "in" ? "Entrar" : "Criar conta"}</button>
        </form>
      </div>
    </div>
  );
}
