"use client";
import { PERIODS } from "@/lib/util";
import { cx, inp } from "@/components/ui";

export default function PeriodPicker({ k, setK, from, setFrom, to, setTo }: any) {
  return (
    <>
      <select className={cx(inp, "max-w-[12rem]")} value={k} onChange={(e) => setK(e.target.value)}>
        {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {k === "custom" && (
        <>
          <input type="date" className={cx(inp, "max-w-[10rem]")} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className={cx(inp, "max-w-[10rem]")} value={to} onChange={(e) => setTo(e.target.value)} />
        </>
      )}
    </>
  );
}
