"use client";

import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useState } from "react";

const ROLES = ["Admin", "Developer", "Support"] as const;
type Role = (typeof ROLES)[number];

const RIGHTS = [
  { name: "See jobs", to: "see jobs", roles: ["Admin", "Developer", "Support"] },
  { name: "Replay jobs", to: "replay jobs", roles: ["Admin", "Developer"] },
  { name: "Pause queues", to: "pause queues", roles: ["Admin", "Developer"] },
  { name: "See payloads", to: "see payloads", roles: ["Admin"] },
  { name: "Change limits", to: "change limits", roles: ["Admin"] },
  { name: "Create keys", to: "create keys", roles: ["Admin"] },
];

type Entry = { id: number; who: string; what: string; at: string };

/** Made-up people of the made-up company in the dashboard. */
const EARLIER: Entry[] = [
  { id: 5, who: "Mara Lindqvist", what: "set the limit for Brontide to 4 jobs at once", at: "09:41" },
  { id: 4, who: "Tomás Reyes", what: "replayed 42 failed jobs", at: "09:18" },
  { id: 3, who: "Priya Nair", what: "signed in with Okta", at: "09:02" },
  { id: 2, who: "Mara Lindqvist", what: "paused the queue “low”", at: "08:57" },
  { id: 1, who: "Jonas Weber", what: "created a key for the billing service", at: "08:30" },
];
const LINES = EARLIER.length;

/** Change what a role may do, and the audit log writes it down. */
export function Access() {
  const [allowed, setAllowed] = useState(() => new Set(RIGHTS.flatMap(({ name, roles }) => roles.map((role) => `${role}: ${name}`))));
  const [log, setLog] = useState(EARLIER);

  function change(role: Role, { name, to }: (typeof RIGHTS)[number]) {
    const right = `${role}: ${name}`;
    const allow = !allowed.has(right);
    const next = new Set(allowed);
    if (allow) next.add(right);
    else next.delete(right);
    setAllowed(next);
    setLog([{ id: log[0].id + 1, who: "You", what: allow ? `let the role ${role} ${to}` : `took away ${role}’s right to ${to}`, at: "now" }, ...log].slice(0, LINES));
  }

  return (
    <div className="grid border-t lg:grid-cols-2">
      <div className="border-b lg:border-r lg:border-b-0">
        <table className="w-full table-fixed text-left text-[13px]">
          <thead>
            <tr className="h-14 border-b [&>th]:font-normal [&>th]:text-subtle">
              <th scope="col" className="w-[36%] pl-5 sm:pl-10">
                Roles
              </th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="text-center">
                  {role}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RIGHTS.map((right) => (
              <tr key={right.name} className="h-[3.4rem] border-b last:border-b-0">
                <th scope="row" className="pl-5 font-normal sm:pl-10">
                  {right.name}
                </th>
                {ROLES.map((role) => (
                  <td key={role} className="text-center">
                    <Tick label={`${role}: ${right.name}`} on={allowed.has(`${role}: ${right.name}`)} fixed={role === "Admin"} onChange={() => change(role, right)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <div className="flex h-14 items-center justify-between border-b px-5 text-[13px] text-subtle sm:px-10">
          <h3>Audit log</h3>
          <span>Kept for as long as you need</span>
        </div>
        <div role="log" aria-label="Audit log" className="px-5 py-3 sm:px-10">
          <ol>
            {log.map(({ id, who, what, at }) => (
              <li key={id} className={cn("flex h-[3.75rem] items-center gap-4 text-[13px]", id > LINES && "appear")}>
                <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium", who === "You" ? "border-foreground bg-foreground text-background" : "border-border-strong bg-raised text-muted-foreground")}>
                  {who === "You" ? "You" : who.split(" ").map((name) => name[0])}
                </span>
                <p className="min-w-0 text-muted-foreground">
                  <span className="text-foreground">{who}</span> {what}
                </p>
                <span className="ml-auto text-xs text-subtle tabular-nums">{at}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function Tick({ label, on, fixed, onChange }: { label: string; on: boolean; fixed: boolean; onChange: () => void }) {
  return (
    <label className={cn("relative inline-flex size-9 items-center justify-center", fixed ? "cursor-not-allowed" : "cursor-pointer")}>
      <input type="checkbox" checked={on} disabled={fixed} onChange={onChange} aria-label={label} className="peer sr-only" />
      <span
        className={cn(
          "flex size-5 items-center justify-center rounded-md border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-foreground",
          on ? "border-foreground bg-foreground text-background" : "border-[#5c5c5c] hover:border-foreground",
          fixed && "opacity-45",
        )}
      >
        {on && <Check className="size-3.5" strokeWidth={2.5} aria-hidden />}
      </span>
    </label>
  );
}
