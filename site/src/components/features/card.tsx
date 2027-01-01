import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** A feature in one sentence, with a working demo below it. */
export function FeatureCard({
  id,
  title,
  text,
  className,
  children,
}: {
  id: string;
  title: string;
  text: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // The id is not on the moving part, or links to the card would stop at the wrong height.
    <div id={id} className={cn("flex min-w-0", className)}>
      <article className="enter flex min-w-0 flex-1 flex-col rounded-3xl border bg-[linear-gradient(180deg,#0d0d0d,#060606)] p-5 sm:p-8">
        <h3 className="title text-[1.7rem] tracking-[-0.035em]">{title}</h3>
        <p className="mt-2.5 max-w-md text-[15px] leading-relaxed text-pretty text-muted-foreground">{text}</p>
        <div className="mt-8 flex flex-1 flex-col">{children}</div>
      </article>
    </div>
  );
}

export const controlLabel = "text-[13px] text-subtle";
export const selectLook =
  "h-9 w-full cursor-pointer appearance-none rounded-lg border border-border-strong bg-background bg-[url(/chevron.svg)] bg-[position:right_0.6rem_center] bg-no-repeat pr-8 pl-3 text-[13px] text-foreground transition-colors hover:border-subtle";
