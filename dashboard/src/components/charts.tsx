"use client";

import type { StatsBucket } from "@/lib/types";
import { duration } from "@/lib/format";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

const time = (t: string) => new Date(t).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
const axis = { stroke: "var(--subtle)", fontSize: 11, tickLine: false, axisLine: false } as const;

function ChartTooltip({ active, payload, label, unit }: TooltipContentProps<number, string> & { unit?: "ms" }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-36 rounded-lg border bg-card/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
      <div className="mb-1.5 font-medium">{time(String(label))}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-sm" style={{ background: String(p.color) }} />
            {String(p.name)}
          </span>
          <span className="font-mono tabular-nums">{unit === "ms" ? duration(Number(p.value)) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function ThroughputChart({ data }: { data: StatsBucket[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="12%">
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="t" tickFormatter={time} minTickGap={40} {...axis} />
        <YAxis allowDecimals={false} width={40} tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))} {...axis} />
        <Tooltip cursor={{ fill: "var(--muted)" }} content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} />} />
        <Bar dataKey="succeeded" name="Succeeded" stackId="a" fill="var(--chart-1)" isAnimationActive={false} />
        <Bar dataKey="failed" name="Failed" stackId="a" fill="var(--chart-2)" isAnimationActive={false} />
        <Bar dataKey="timed_out" name="Timed out" stackId="a" fill="var(--chart-3)" isAnimationActive={false} />
        <Bar dataKey="lost" name="Lost" stackId="a" fill="var(--chart-4)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function LatencyChart({ data }: { data: StatsBucket[] }) {
  // Bars, not interpolated lines: idle intervals stay visibly empty instead of being bridged
  // by invented data. p50 is drawn as a marker on top of each p95 bar.
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="12%">
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="t" tickFormatter={time} minTickGap={40} {...axis} />
        <YAxis width={52} tickFormatter={(v: number) => duration(v)} {...axis} />
        <Tooltip cursor={{ fill: "var(--muted)" }} content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} unit="ms" />} />
        <Bar dataKey="p95_ms" name="p95" fill="var(--chart-3)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
        <Line
          dataKey="p50_ms"
          name="p50"
          stroke="none"
          dot={{ r: 2.25, fill: "var(--chart-1)", strokeWidth: 0 }}
          activeDot={{ r: 3.5, fill: "var(--chart-1)" }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  const data = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={36}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.15} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke="var(--chart-2)" strokeWidth={1.25} fill="url(#spark)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {i.dashed ? (
            <span className="w-3 border-t border-dashed" style={{ borderColor: i.color }} />
          ) : (
            <span className="size-2 rounded-sm" style={{ background: i.color }} />
          )}
          {i.label}
        </span>
      ))}
    </div>
  );
}
