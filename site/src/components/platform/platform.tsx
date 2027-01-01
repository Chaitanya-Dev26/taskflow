import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Section } from "../ui/layout";
import { Link } from "../ui/link";
import { Limits } from "./limits";
import { Queues } from "./queues";
import { Replay } from "./replay";
import { Retries } from "./retries";
import { Scaling } from "./scaling";
import { Schedules } from "./schedules";

export function Platform() {
  return (
    <Section id="platform" title="Everything that runs behind your product." text="Queues, workflows and schedules in one place.">
      <div className="grid gap-px border-t bg-border md:grid-cols-2 xl:grid-cols-3">
        <Cell id="queues" name="Queues" text="Urgent work goes first.">
          <Queues />
        </Cell>
        <Cell id="retries" name="Retries" text="A service goes down, your job waits and tries again.">
          <Retries />
        </Cell>
        <Cell id="schedules" name="Schedules" text="Every report on time, in every time zone.">
          <Schedules />
        </Cell>
        <Cell id="replay" name="Replay" text="Fix the bug, then run every failed job again in one click.">
          <Replay />
        </Cell>
        <Cell id="limits" name="Limits" text="One big customer never slows down the rest.">
          <Limits />
        </Cell>
        <Cell id="scaling" name="Scaling" text="More workers when it’s busy, fewer when it’s quiet.">
          <Scaling />
        </Cell>
      </div>
    </Section>
  );
}

/** A piece of the product, and the one thing to remember about it. */
function Cell({ id, name, text, children }: { id: string; name: string; text: string; children: ReactNode }) {
  return (
    <article id={id} className="flex min-w-0 scroll-mt-24 flex-col bg-background">
      <div className="h-[19.5rem] overflow-hidden">{children}</div>
      <div className="flex flex-1 items-start justify-between gap-6 px-5 pt-6 pb-7 sm:px-10 sm:pb-9">
        <div className="min-h-[2.8em] text-[17px] leading-[1.4] tracking-[-0.015em] text-pretty">
          <h3 className="inline font-medium">{name}.</h3> <p className="inline text-subtle">{text}</p>
        </div>
        <Link
          href={`/docs#${id}`}
          aria-label={`${name} in the docs`}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border-strong text-muted-foreground transition-colors hover:border-foreground hover:bg-foreground hover:text-background"
        >
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </article>
  );
}
