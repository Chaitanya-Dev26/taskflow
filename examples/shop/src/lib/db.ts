/**
 * In-memory store: this is a demo shop, so a real database would only add noise.
 * Kept on globalThis so it survives Next.js dev hot-reloads. All shop data lives here;
 * TaskFlow never touches it directly.
 */
export interface Product {
  id: string;
  name: string;
  price: number;
  tagline: string;
  flaky?: boolean;
}
export type OrderStatus = "pending" | "invoicing" | "invoiced" | "failed";
export interface Order {
  /** Display number (ORD-0001). Restarts at 1 when the demo restarts, so NOT unique over time. */
  id: string;
  /** Globally unique id: use this for anything that must never collide (idempotency keys). */
  uid: string;
  productId: string;
  amount: number;
  status: OrderStatus;
  jobId?: string;
  invoiceId?: string;
  invoiceAttempts: number;
  error?: string;
  createdAt: string;
}
export interface User {
  email: string;
  welcomeJobId?: string;
  createdAt: string;
}
export interface ShopEvent {
  ts: string;
  kind: "enqueue" | "target" | "callback" | "schedule";
  message: string;
  jobId?: string;
}
export interface Invoice {
  id: string;
  orderId: string;
  jobId: string;
  amount: number;
  createdAt: string;
}

export const PRODUCTS: Product[] = [
  { id: "notebook", name: "Graphite Notebook", price: 18, tagline: "A5 · dot grid · 160 pages" },
  { id: "lamp", name: "Monolith Desk Lamp", price: 74, tagline: "Brushed steel · warm dim" },
  {
    id: "headphones",
    name: "Echo Headphones",
    price: 129,
    tagline: "Flaky warehouse API: first 2 invoice attempts fail",
    flaky: true,
  },
];

interface Store {
  orders: Map<string, Order>;
  users: Map<string, User>;
  invoices: Map<string, Invoice>; // by orderId
  events: ShopEvent[];
  seq: { order: number; invoice: number };
}

const g = globalThis as unknown as { __shop?: Store };
const store: Store = (g.__shop ??= {
  orders: new Map(),
  users: new Map(),
  invoices: new Map(),
  events: [],
  seq: { order: 0, invoice: 0 },
});

export const db = {
  product: (id: string) => PRODUCTS.find((p) => p.id === id),

  createOrder(productId: string): Order {
    const p = db.product(productId);
    if (!p) throw new Error(`unknown product ${productId}`);
    const id = `ORD-${String(++store.seq.order).padStart(4, "0")}`;
    const order: Order = { id, uid: crypto.randomUUID(), productId, amount: p.price, status: "pending", invoiceAttempts: 0, createdAt: new Date().toISOString() };
    store.orders.set(id, order);
    return order;
  },
  order: (id: string) => store.orders.get(id),
  updateOrder(id: string, patch: Partial<Order>) {
    const o = store.orders.get(id);
    if (o) Object.assign(o, patch);
    return o;
  },
  orderByJob: (jobId: string) => [...store.orders.values()].find((o) => o.jobId === jobId),
  orders: () => [...store.orders.values()].reverse(),

  /** Idempotent: a retried or duplicated dispatch for the same order returns the same invoice. */
  createInvoice(orderId: string, jobId: string): Invoice {
    const existing = store.invoices.get(orderId);
    if (existing) return existing;
    const order = store.orders.get(orderId);
    if (!order) throw new Error(`unknown order ${orderId}`);
    const inv: Invoice = {
      id: `INV-${String(++store.seq.invoice).padStart(4, "0")}`,
      orderId,
      jobId,
      amount: order.amount,
      createdAt: new Date().toISOString(),
    };
    store.invoices.set(orderId, inv);
    return inv;
  },

  upsertUser(email: string): User {
    const u = store.users.get(email) ?? { email, createdAt: new Date().toISOString() };
    store.users.set(email, u);
    return u;
  },
  users: () => [...store.users.values()].reverse(),

  log(kind: ShopEvent["kind"], message: string, jobId?: string) {
    store.events.unshift({ ts: new Date().toISOString(), kind, message, jobId });
    store.events.length = Math.min(store.events.length, 50);
  },
  events: () => store.events,
};
