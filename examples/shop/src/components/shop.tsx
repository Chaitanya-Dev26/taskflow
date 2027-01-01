"use client";

import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  Check,
  CircleAlert,
  FileText,
  Loader,
  Mail,
  Package,
  RotateCw,
  Send,
  ShoppingBag,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

type Product = { id: string; name: string; price: number; tagline: string; flaky?: boolean };
type Order = {
  id: string;
  productId: string;
  amount: number;
  status: "pending" | "invoicing" | "invoiced" | "failed";
  jobId?: string;
  invoiceId?: string;
  invoiceAttempts: number;
  error?: string;
  createdAt: string;
};
type User = { email: string; welcomeJobId?: string; welcomeState: string | null; welcomeAttempts: number };
type ShopEvent = { ts: string; kind: "enqueue" | "target" | "callback" | "schedule"; message: string; jobId?: string };
type State = { products: Product[]; orders: Order[]; users: User[]; events: ShopEvent[]; dashboardUrl: string };

const EVENT_ICON: Record<ShopEvent["kind"], LucideIcon> = { enqueue: Send, target: Webhook, callback: Bell, schedule: CalendarClock };
const EVENT_LABEL: Record<ShopEvent["kind"], string> = {
  enqueue: "Shop → TaskFlow",
  target: "TaskFlow → shop · job",
  callback: "TaskFlow → shop · callback",
  schedule: "Cron",
};

function useShopState() {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/state", { cache: "no-store" })
        .then((r) => r.json())
        .then((s: State) => alive && setState(s))
        .catch(() => {});
    void load();
    const t = setInterval(load, 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return state;
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.04)] ${className}`}>{children}</section>;
}
function CardTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5 border-b px-5 py-3.5">
      <Icon className="size-4 text-muted-foreground" strokeWidth={1.75} />
      <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
      {hint && <span className="ml-auto text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

function OrderStatus({ o }: { o: Order }) {
  const base = "inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium";
  if (o.status === "invoiced")
    return (
      <span className={`${base} border-transparent bg-muted`}>
        <Check className="size-3" /> Invoiced · {o.invoiceId}
      </span>
    );
  if (o.status === "failed")
    return (
      <span className={`${base} border-foreground bg-foreground text-background`}>
        <CircleAlert className="size-3" /> Failed
      </span>
    );
  if (o.status === "invoicing" && o.invoiceAttempts > 0)
    return (
      <span className={`${base} border-dashed border-foreground/50`}>
        <RotateCw className="size-3 animate-spin" /> Invoicing · attempt {o.invoiceAttempts}
      </span>
    );
  return (
    <span className={`${base} text-muted-foreground`}>
      <Loader className="size-3 animate-spin" /> Queued
    </span>
  );
}

export function Shop() {
  const s = useShopState();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const dash = s?.dashboardUrl ?? "http://localhost:3100/dashboard";

  async function post(path: string, body: object, key: string) {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) setMsg(data.error ?? `HTTP ${r.status}`);
      return r.ok;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-foreground text-background">
            <ShoppingBag className="size-4.5" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight">Monochrome Goods</h1>
            <p className="text-xs text-muted-foreground">An example shop: every background task runs on TaskFlow</p>
          </div>
        </div>
        <a href={dash} target="_blank" className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-medium hover:bg-muted">
          Open TaskFlow dashboard <ArrowUpRight className="size-3.5" />
        </a>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle icon={Package} title="Products" hint="Buy → invoice via HTTP target + signed callback" />
            <div className="grid gap-px bg-border sm:grid-cols-3">
              {(s?.products ?? []).map((p) => (
                <div key={p.id} className="flex flex-col bg-background p-5">
                  <div className="mb-4 flex aspect-[4/3] items-center justify-center rounded-lg border bg-surface">
                    <Package className="size-8 text-subtle" strokeWidth={1.25} />
                  </div>
                  <div className="text-sm font-medium">{p.name}</div>
                  <div className={`mt-0.5 text-xs ${p.flaky ? "text-foreground" : "text-muted-foreground"}`}>
                    {p.flaky && <CircleAlert className="mr-1 inline size-3 -translate-y-px" />}
                    {p.tagline}
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <span className="text-lg font-semibold tabular-nums">${p.price}</span>
                    <button
                      onClick={() => post("/api/checkout", { productId: p.id }, p.id)}
                      disabled={busy === p.id}
                      className="h-8 rounded-lg bg-foreground px-3 text-xs font-medium text-background transition hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
                    >
                      Buy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle icon={FileText} title="Orders" hint="updates live from TaskFlow callbacks" />
            {s && s.orders.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">No orders yet. Buy something above.</p>
            ) : (
              <ul className="divide-y">
                {(s?.orders ?? []).map((o) => (
                  <li key={o.id} className="flex items-center gap-4 px-5 py-3">
                    <span className="w-20 font-mono text-xs">{o.id}</span>
                    <span className="flex-1 text-sm">{s?.products.find((p) => p.id === o.productId)?.name}</span>
                    <span className="w-14 text-right text-sm tabular-nums">${o.amount}</span>
                    <span className="w-52">
                      <OrderStatus o={o} />
                    </span>
                    {o.jobId && (
                      <a href={`${dash}/jobs/${o.jobId}`} target="_blank" className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
                        job <ArrowUpRight className="size-3" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardTitle icon={Mail} title="Create an account" hint="welcome email via worker" />
            <form
              className="space-y-3 p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await post("/api/signup", { email }, "signup")) setEmail("");
              }}
            >
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-9 w-full rounded-lg border bg-background px-3 text-sm focus:border-foreground/40 focus:outline-none"
              />
              <button
                disabled={busy === "signup"}
                className="h-9 w-full rounded-lg bg-foreground text-sm font-medium text-background transition hover:opacity-90 disabled:opacity-40"
              >
                Sign up
              </button>
              {msg && <p className="text-xs font-medium">{msg}</p>}
            </form>
            {(s?.users.length ?? 0) > 0 && (
              <ul className="divide-y border-t">
                {s!.users.map((u) => (
                  <li key={u.email} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                    <span className="truncate">{u.email}</span>
                    <a href={`${dash}/jobs/${u.welcomeJobId}`} target="_blank" className="inline-flex shrink-0 items-center gap-1 text-muted-foreground hover:text-foreground">
                      {u.welcomeState === "succeeded" ? <Check className="size-3" /> : <Loader className="size-3 animate-spin" />}
                      email {u.welcomeState ?? "…"}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle icon={Webhook} title="TaskFlow traffic" hint="newest first" />
            {s && s.events.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-muted-foreground">Calls between the shop and TaskFlow appear here.</p>
            ) : (
              <ol className="max-h-[420px] divide-y overflow-auto">
                {(s?.events ?? []).map((e, i) => {
                  const Icon = EVENT_ICON[e.kind];
                  return (
                    <li key={i} className="flex gap-3 px-5 py-2.5">
                      <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-subtle">
                          {EVENT_LABEL[e.kind]} · {new Date(e.ts).toLocaleTimeString("en-US", { hour12: false })}
                        </div>
                        <div className="truncate text-xs">{e.message}</div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
