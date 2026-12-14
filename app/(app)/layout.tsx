"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { Icon, Spinner, cx, btnS } from "@/components/ui";
import { relevant } from "@/lib/util";
import Logo from "@/components/Logo";
import { BRAND } from "@/lib/brand";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { loading, profile, isManager, signOut } = useAuth();
  const path = usePathname();
  const r = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => { if (!loading && !profile) r.replace("/login"); }, [loading, profile, r]);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!profile || profile.status !== "ativo") return;
    (async () => {
      const [a, b] = await Promise.all([
        supabase.from("announcements").select("id,audience,target_users").eq("archived", false),
        supabase.from("announcement_reads").select("announcement_id"),
      ]);
      const read = new Set((b.data || []).map((x: any) => x.announcement_id));
      setUnread((a.data || []).filter((x: any) => relevant(x, profile) && !read.has(x.id)).length);
    })();
  }, [profile, path]);

  if (loading || !profile)
    return <div className="flex h-screen items-center justify-center"><Spinner /></div>;

  if (profile.status !== "ativo")
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-lg font-semibold">Conta {profile.status === "bloqueado" ? "bloqueada" : "inativa"}</h1>
        <p className="max-w-sm text-sm text-slate-500">Procure um gerente para reativar seu acesso.</p>
        <button className={btnS} onClick={async () => { await signOut(); r.replace("/login"); }}>Sair</button>
      </div>
    );

  const nav = [
    { href: "/dashboard", label: "Dashboard", icon: "home", show: true },
    { href: "/movimentacao", label: "Movimentação rápida", icon: "bolt", show: isManager || profile.can_register_exits },
    { href: "/estoque", label: "Estoque", icon: "box", show: true },
    { href: "/lotes", label: "Lotes e validade", icon: "clock", show: true },
    { href: "/mercadorias", label: "Mercadorias", icon: "tag", show: true },
    { href: "/inventario", label: "Inventário", icon: "check", show: isManager },
    { href: "/historico", label: "Histórico", icon: "clock", show: true },
    { href: "/relatorios", label: "Relatórios", icon: "chart", show: isManager },
    { href: "/comunicados", label: "Comunicados", icon: "bell", show: true, badge: unread },
    { href: "/armazenamento", label: "Armazenamento", icon: "cloud", show: isManager },
    { href: "/exportar", label: "Exportar dados", icon: "down", show: isManager },
    { href: "/usuarios", label: "Usuários", icon: "users", show: isManager },
    { href: "/configuracoes", label: "Configurações", icon: "gear", show: true },
  ].filter((n) => n.show);

  const side = (
    <div className="flex h-full flex-col bg-brand-navy text-slate-200">
      <div className="flex items-center gap-3 px-5 py-5"><Logo size={44} /><div><div className="text-sm font-bold leading-tight text-white">{BRAND.name}</div><div className="text-[11px] leading-tight text-slate-300">{BRAND.subtitle}</div></div></div>
      <nav className="flex-1 space-y-1 px-3">
        {nav.map((n) => {
          const on = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition", on ? "bg-brand-orange font-semibold text-brand-navy" : "hover:bg-brand-navy-light")}>
              <Icon name={n.icon} className="h-5 w-5 shrink-0" />
              <span className="flex-1">{n.label}</span>
              {!!(n as any).badge && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs text-white">{(n as any).badge}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="truncate text-sm font-medium text-white">{profile.full_name}</div>
        <div className="mb-3 text-xs text-slate-400">{isManager ? "Gerente" : "Funcionário"}</div>
        <button onClick={async () => { await signOut(); r.replace("/login"); }} className="flex items-center gap-2 text-sm text-slate-300 hover:text-white">
          <Icon name="out" className="h-4 w-4" /> Sair
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%]">{side}</aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded p-1 hover:bg-slate-100"><Icon name="menu" /></button>
        <Logo size={30} /><span className="text-sm font-bold text-brand-navy">{BRAND.name}</span>
        {unread > 0 && <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-xs text-white">{unread} novo(s)</span>}
      </header>
      <main className="px-4 py-6 lg:ml-64 lg:px-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
