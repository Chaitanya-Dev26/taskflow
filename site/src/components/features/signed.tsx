"use client";

import { sign } from "@/lib/signature";
import { cn } from "@/lib/utils";
import { ArrowDown, ShieldCheck, ShieldX, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../ui/button";
import { controlLabel, FeatureCard } from "./card";

const ORIGINAL = '{"invoice": 1042, "amount": 90}';
const SECRET = "whsec_example";
const SENT_AT = 1_798_761_600;
/** Signature of ORIGINAL with this secret and time, as TaskFlow would send it. */
const SIGNATURE = "t=1798761600,v1=5a3669c3c1c6a714cbf515fedb7ee95dab9895f0ee17ea86ddac2ce501195b1a";

const short = (signature: string) => signature.split("v1=")[1]?.slice(0, 24) ?? "";

export function SignedCard({ className }: { className?: string }) {
  const [message, setMessage] = useState(ORIGINAL);
  const [computed, setComputed] = useState(SIGNATURE);
  const genuine = computed === SIGNATURE;

  // Your app does the same: it signs what arrived with the secret, and compares.
  useEffect(() => {
    let latest = true;
    if (crypto.subtle) sign(SECRET, message, SENT_AT).then((signature) => latest && setComputed(signature));
    return () => void (latest = false);
  }, [message]);

  const Icon = genuine ? ShieldCheck : ShieldX;
  return (
    <FeatureCard
      id="signed"
      title="Calls you can trust"
      text="When TaskFlow calls your app, it signs the message. Change one character on the way, and your app can tell."
      className={className}
    >
      <div>
        <div className="mb-1.5 flex h-5 items-center justify-between">
          <label htmlFor="signed-message" className={controlLabel}>
            Message on its way to your app
          </label>
          {message !== ORIGINAL && (
            <button type="button" onClick={() => setMessage(ORIGINAL)} className="flex items-center gap-1.5 text-[13px] text-subtle transition-colors hover:text-foreground">
              <Undo2 className="size-3.5" /> Undo
            </button>
          )}
        </div>
        <input
          id="signed-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          className="h-12 w-full rounded-xl border border-border-strong bg-background px-4 font-mono text-[13px] transition-colors hover:border-subtle"
        />
      </div>
      <ArrowDown className="mx-auto my-3.5 size-4 text-subtle" aria-hidden />
      <dl className="grid gap-2 rounded-xl border bg-background p-4 font-mono text-xs">
        <Row label="from TaskFlow" value={short(SIGNATURE)} />
        <Row label="your check" value={short(computed)} different={!genuine} />
      </dl>
      <div className="mt-auto pt-4">
        <div
          role="status"
          className={cn(
            "flex flex-wrap items-center gap-3.5 rounded-xl border p-4 text-sm transition-colors duration-300",
            genuine ? "border-foreground bg-foreground text-background" : "hatch border-dashed border-border-strong",
          )}
        >
          <Icon className="size-5 shrink-0" strokeWidth={1.7} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{genuine ? "Accepted" : "Rejected"}</span>
            <span className={genuine ? "text-background/70" : "text-muted-foreground"}>
              {genuine ? "It came from TaskFlow, unchanged." : "The message was changed on the way."}
            </span>
          </span>
          {genuine && (
            <Button size="sm" onClick={() => setMessage(ORIGINAL.replace("90", "9000"))} className="border-background/25 max-sm:w-full sm:ml-auto bg-transparent text-background hover:border-background/50 hover:bg-background/10">
              Change the amount
            </Button>
          )}
        </div>
      </div>
    </FeatureCard>
  );
}

function Row({ label, value, different }: { label: string; value: string; different?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <dt className="w-24 shrink-0 text-subtle">{label}</dt>
      <dd className={cn("min-w-0 truncate", different && "text-subtle line-through decoration-foreground")}>{value}…</dd>
    </div>
  );
}
