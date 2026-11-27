"use client";

import { Button } from "@/components/ui/button";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { Moon, RefreshCw, Sun } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

/** Theme state lives on <html class="dark">; subscribe to it instead of mirroring it in React state. */
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}

function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("tf-theme", next ? "dark" : "light");
        } catch {}
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

/**
 * Fixed-size live indicator. Its text and width NEVER change (a width change used to push
 * the header buttons sideways on every 2 s refetch and make them flicker under the cursor,
 * ISSUE-020). Sync activity is shown only by the dot, inside a fixed 8×8 box.
 */
export function LiveIndicator() {
  const fetching = useIsFetching() > 0;
  return (
    <div
      className="flex h-7 shrink-0 items-center gap-2 rounded-full border bg-card px-2.5 text-[11px] text-muted-foreground shadow-card"
      title={fetching ? "Refreshing…" : "Auto-refresh every 2 seconds"}
    >
      <span className="relative flex size-2 items-center justify-center">
        {fetching ? (
          <span className="size-2 animate-spin rounded-full border border-foreground border-t-transparent" />
        ) : (
          <span className="live-dot relative size-1.5 rounded-full bg-foreground text-foreground" />
        )}
      </span>
      Live
      <span className="text-subtle">·</span>
      <span className="tabular-nums">2s</span>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  const qc = useQueryClient();
  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-4 px-6 lg:px-8">
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold tracking-tight">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <LiveIndicator />
          <Button variant="ghost" size="icon" aria-label="Refresh" onClick={() => void qc.invalidateQueries()}>
            <RefreshCw />
          </Button>
          <ThemeToggle />
        </div>
      </div>
      {description && <div className="sr-only">{description}</div>}
    </header>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1400px] space-y-6 px-6 py-6 lg:px-8">{children}</div>;
}

export function Intro({ children }: { children: ReactNode }) {
  return <p className="max-w-2xl text-sm text-muted-foreground">{children}</p>;
}
