"use client";

import { useQueues, useStats } from "@/lib/api";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  BookOpen,
  CalendarClock,
  Cpu,
  Layers,
  LayoutDashboard,
  ListChecks,
  OctagonX,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";

type Item = { href: string; label: string; icon: LucideIcon; count?: "dead" | "paused" };
const NAV: { section: string; items: Item[] }[] = [
  {
    section: "Monitor",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/jobs", label: "Jobs", icon: ListChecks },
      { href: "/queues", label: "Queues", icon: Layers, count: "paused" },
      { href: "/workers", label: "Workers", icon: Cpu },
    ],
  },
  {
    section: "Manage",
    items: [
      { href: "/schedules", label: "Schedules", icon: CalendarClock },
      { href: "/dead-letter", label: "Dead letter", icon: OctagonX, count: "dead" },
      { href: "/targets", label: "HTTP targets", icon: Webhook },
    ],
  },
];

/** Reads the URL, which is runtime data: render inside <Suspense> (see layout.tsx). */
export function Sidebar() {
  return <SidebarView pathname={usePathname()} />;
}

/** Same sidebar with no active item: the prerendered fallback while the path streams in. */
export function SidebarFallback() {
  return <SidebarView pathname="" />;
}

function SidebarView({ pathname }: { pathname: string }) {
  const stats = useStats(60);
  const queues = useQueues();
  const counts = {
    dead: stats.data?.totals_by_state.dead ?? 0,
    paused: queues.data?.queues.filter((q) => q.paused).length ?? 0,
  };

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-background md:flex">
      <div className="flex h-14 items-center border-b px-5">
        <Logo />
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="mb-1.5 px-2 text-[10px] font-medium uppercase tracking-[0.12em] text-subtle">{group.section}</div>
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon, count }) => {
                const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
                const n = count ? counts[count] : 0;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      className={cn(
                        "group flex h-8 items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors",
                        active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <Icon className={cn("size-4", active ? "text-foreground" : "text-subtle group-hover:text-foreground")} strokeWidth={1.75} />
                      <span className="flex-1">{label}</span>
                      {n > 0 && (
                        <span
                          className={cn(
                            "min-w-5 rounded-full px-1.5 text-center text-[10px] font-semibold leading-5 tabular-nums",
                            count === "dead" ? "bg-foreground text-background" : "border text-muted-foreground",
                          )}
                        >
                          {count === "paused" ? `${n} paused` : num(n)}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t p-3">
        <a
          href="http://localhost:8080/docs"
          className="flex h-8 items-center gap-2.5 rounded-lg px-2 text-[13px] text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        >
          <BookOpen className="size-4 text-subtle" strokeWidth={1.75} />
          API &amp; docs
        </a>
      </div>
    </aside>
  );
}
