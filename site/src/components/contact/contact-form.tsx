"use client";

import { cn } from "@/lib/utils";
import { Check, CircleAlert } from "lucide-react";
import { useState, type ComponentProps, type FormEvent } from "react";
import { Button } from "../ui/button";

/**
 * Where messages are sent, as JSON: {"name", "email", "company", "message"}. The site is plain
 * files and can't store anything itself, so until this address is set the form says that
 * nothing was sent.
 */
const CONTACT_URL = process.env.NEXT_PUBLIC_CONTACT_URL;

type Status = "ready" | "sending" | "sent" | "failed" | "not connected";

const MESSAGES: Partial<Record<Status, string>> = {
  sent: "Thank you. We have your message and will write back.",
  failed: "That didn’t work, and your message wasn’t sent. Please try again.",
  "not connected": "This form isn’t connected yet, so your message wasn’t sent.",
};

export function ContactForm() {
  const [status, setStatus] = useState<Status>("ready");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!CONTACT_URL) return setStatus("not connected");
    const message = Object.fromEntries(new FormData(e.currentTarget));
    setStatus("sending");
    const response = await fetch(CONTACT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
    }).catch(() => undefined);
    setStatus(response?.ok ? "sent" : "failed");
  }

  const message = MESSAGES[status];
  const Icon = status === "sent" ? Check : CircleAlert;
  return (
    <form onSubmit={onSubmit} onChange={() => setStatus("ready")} className="grid gap-x-5 gap-y-6 px-5 py-10 sm:grid-cols-2 sm:px-10 sm:py-14">
      <Field label="Name" name="name" required autoComplete="name" />
      <Field label="Company" name="company" required autoComplete="organization" />
      <Field label="Work email" name="email" type="email" required autoComplete="email" className="sm:col-span-2" />
      <label className="text-sm font-medium sm:col-span-2">
        What runs behind your product today?
        <textarea name="message" required rows={5} className={cn(input, "h-auto resize-y py-3")} />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" variant="primary" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send"}
        </Button>
        <p role="status" className="mt-5 flex min-h-6 gap-2.5 text-sm leading-6 text-muted-foreground">
          {message && (
            <>
              <Icon className="mt-1 size-4 shrink-0 text-foreground" aria-hidden /> {message}
            </>
          )}
        </p>
      </div>
    </form>
  );
}

const input = "mt-2.5 block h-12 w-full rounded-xl border border-border-strong bg-background px-4 text-base font-normal transition-colors hover:border-subtle sm:text-[15px]";

const Field = ({ label, className, ...props }: ComponentProps<"input"> & { label: string }) => (
  <label className={cn("text-sm font-medium", className)}>
    {label}
    <input className={input} {...props} />
  </label>
);
