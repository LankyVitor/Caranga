"use client";
import React from "react";

export const cx = (...a: any[]) => a.filter(Boolean).join(" ");
export const btn =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed";
export const btnP = btn + " bg-brand-orange text-brand-navy font-semibold hover:bg-brand-orange-dark";
export const btnS = btn + " border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";
export const btnD = btn + " bg-rose-600 text-white hover:bg-rose-700";
export const inp =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/30 disabled:bg-slate-100";

const ICONS: Record<string, string> = {
  home: "M3 12l9-9 9 9M5 10v10h14V10",
  bolt: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
  box: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  tag: "M20 12l-8 8-9-9V3h8l9 9zM7.5 7.5h.01",
  clock: "M12 6v6l4 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  bell: "M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0",
  users: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8",
  gear: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
  check: "M20 6L9 17l-5-5",
  cloud: "M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z",
  down: "M12 3v12m0 0l-4-4m4 4l4-4M4 21h16",
  menu: "M3 6h18M3 12h18M3 18h18",
  x: "M6 6l12 12M18 6L6 18",
  out: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
};
export function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Spinner() {
  return <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-brand-orange" />;
}

const TONES: Record<string, string> = {
  green: "bg-emerald-100 text-emerald-700",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-rose-100 text-rose-700",
  slate: "bg-slate-100 text-slate-600",
  indigo: "bg-orange-100 text-brand-orange-text",
  blue: "bg-sky-100 text-sky-700",
};
export function Badge({ tone = "slate", children }: { tone?: string; children: React.ReactNode }) {
  return <span className={cx("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

export function Card({ title, action, children, className }: any) {
  return (
    <section className={cx("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageTitle({ title, sub, action }: any) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-brand-navy">{title}</h1>
        {sub && <p className="text-sm text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, hint, children }: any) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export function Alert({ kind = "err", children }: { kind?: "err" | "ok" | "warn"; children: React.ReactNode }) {
  const c = kind === "ok" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : kind === "warn" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-rose-50 text-rose-800 border-rose-200";
  return <div className={cx("rounded-lg border px-3 py-2 text-sm", c)}>{children}</div>;
}

export function Modal({ open, onClose, title, children }: any) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BarChart({ data }: { data: { label: string; a: number; b: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const W = Math.max(data.length * 34, 300), H = 120;
  const step = W / Math.max(data.length, 1);
  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full min-w-[320px]" role="img" aria-label="Gráfico de movimentações">
          {data.map((d, i) => {
            const x = i * step + 4, bw = (step - 8) / 2;
            const ha = (d.a / max) * H, hb = (d.b / max) * H;
            return (
              <g key={i}>
                <rect x={x} y={H - ha} width={bw} height={ha} rx="2" className="fill-emerald-500" />
                <rect x={x + bw} y={H - hb} width={bw} height={hb} rx="2" className="fill-rose-500" />
                <text x={x + bw} y={H + 13} textAnchor="middle" fontSize="9" className="fill-slate-400">{d.label}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-emerald-500" /> Entradas</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-rose-500" /> Saídas</span>
      </div>
    </div>
  );
}

export function HBar({ items, color = "bg-brand-orange" }: { items: { label: string; value: number; text: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="text-sm text-slate-400">Sem dados no período.</p>;
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.label}>
          <div className="flex justify-between text-xs text-slate-600"><span>{i.label}</span><span>{i.text}</span></div>
          <div className="h-2 rounded bg-slate-100"><div className={cx("h-2 rounded", color)} style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            {head.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}
