import { cn } from "@/lib/utils";
import { Cpu, FileText, Mail, Moon } from "lucide-react";
import type { Menu } from "./menus";

function Crash() {
  return (
    <div className="flex gap-2.5">
      {["w-4/5", "w-0", "w-1/3"].map((width, i) => (
        <div key={i} className={cn("w-[4.25rem] rounded-xl border border-border-strong bg-background p-3", i === 1 && "hatch border-dashed text-subtle")}>
          <Cpu className="size-5" strokeWidth={1.5} />
          <span className="mt-5 block h-1 rounded-full bg-muted">
            <span className={cn("block h-full rounded-full bg-foreground", width)} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Jobs() {
  return (
    <div className="w-full px-6">
      {["send_receipt", "resize_image", "import_orders"].map((type, i) => (
        <div
          key={type}
          className="mb-1.5 flex items-center justify-between rounded-lg border border-border-strong bg-background px-3 py-2 font-mono text-[11px] last:mb-0"
          style={{ opacity: 1 - i * 0.3, marginInline: i * 8 }}
        >
          {type}
          <span className="size-1.5 rounded-full bg-foreground" />
        </div>
      ))}
    </div>
  );
}

function Shop() {
  return (
    <div className="flex items-center gap-3">
      {[Mail, FileText, Moon].map((Icon, i) => (
        <span key={i} className="key flex size-14 items-center justify-center rounded-xl first:-rotate-6 last:rotate-6">
          <Icon className="size-5" strokeWidth={1.5} />
        </span>
      ))}
    </div>
  );
}

const ART = { crash: Crash, jobs: Jobs, shop: Shop };

/** The small drawing at the top of a menu's card. */
export function MenuArt({ art }: { art: Menu["card"]["art"] }) {
  const Art = ART[art];
  return (
    <div
      aria-hidden
      className="flex min-h-36 flex-1 items-center justify-center overflow-hidden rounded-lg border bg-[radial-gradient(90%_120%_at_50%_0%,#2b2b2b,#0a0a0a_75%)]"
    >
      <Art />
    </div>
  );
}
