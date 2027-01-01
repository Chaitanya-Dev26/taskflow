"use client";

import { Check, CircleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../ui/button";

/**
 * Where sign-ups are sent, as JSON: {"email": "…"}. The page is plain files and can't store
 * anything itself, so until this address is set the form says that nothing was saved.
 */
const SIGN_UP_URL = process.env.NEXT_PUBLIC_EARLY_ACCESS_URL;

type Status = "ready" | "sending" | "saved" | "failed" | "not connected";

const MESSAGES: Partial<Record<Status, string>> = {
  saved: "You're on the list. We'll write when it opens.",
  failed: "That didn't work, and your email wasn't saved. Please try again.",
  "not connected": "This form isn't connected yet, so your email wasn't saved.",
};

export function EarlyAccessForm() {
  const [status, setStatus] = useState<Status>("ready");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!SIGN_UP_URL) return setStatus("not connected");
    const email = new FormData(e.currentTarget).get("email");
    setStatus("sending");
    const response = await fetch(SIGN_UP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).catch(() => undefined);
    setStatus(response?.ok ? "saved" : "failed");
  }

  const message = MESSAGES[status];
  const Icon = status === "saved" ? Check : CircleAlert;
  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="email" className="text-[15px] font-medium">
        Your email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@company.com"
        onChange={() => setStatus("ready")}
        className="mt-3 h-12 w-full rounded-xl border border-border-strong bg-background px-4 text-base transition-colors placeholder:text-[#6b6b6b] hover:border-subtle sm:text-[15px]"
      />
      <Button type="submit" variant="primary" disabled={status === "sending"} className="mt-3 w-full">
        {status === "sending" ? "Sending…" : "Get early access"}
      </Button>
      <p role="status" className="mt-4 flex min-h-10 gap-2.5 text-[13px] leading-5 text-muted-foreground">
        {message && (
          <>
            <Icon className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden /> {message}
          </>
        )}
      </p>
    </form>
  );
}
