import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** A bare, black window. Claude Code and TaskFlow each work in one. */
export const Pane = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-[20px] border bg-linear-to-b from-[#101010] to-background to-60% px-5 pt-4.5", className)}>
    <span aria-hidden className="flex gap-1.5 *:size-[7px] *:rounded-full *:border *:border-[#5c5c5c]">
      <span />
      <span />
      <span />
    </span>
    {children}
  </div>
);
