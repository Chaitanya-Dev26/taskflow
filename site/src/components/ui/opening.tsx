import type { ReactNode } from "react";
import { JobField } from "./job-field";
import { Frame } from "./layout";

type Props = {
  /** Two short lines. */
  title: [string, string];
  text: string;
  buttons: ReactNode;
  children?: ReactNode;
};

/** The top of the home page and the launch page: two big lines, with jobs running behind them. */
export function Opening({ title: [first, second], text, buttons, children }: Props) {
  return (
    <section className="relative isolate -mt-[4.75rem] overflow-clip">
      <JobField className="absolute inset-x-0 top-0 -z-10 h-[50rem] [mask-image:linear-gradient(black_50%,transparent)]" />
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[50rem] bg-[radial-gradient(56rem_24rem_at_38%_24rem,#000_45%,transparent),radial-gradient(27rem_12rem_at_79%_24rem,#000_45%,transparent)]" />
      <Frame>
        <div className="grid items-end gap-x-14 gap-y-8 px-5 pt-40 pb-14 sm:px-10 sm:pt-52 lg:grid-cols-[1fr_22.5rem] lg:pb-16">
          <h1 className="headline text-[12.6vw] whitespace-nowrap sm:text-[clamp(4.5rem,11.4vw,6.25rem)] lg:text-[clamp(4rem,12.5vw-3.75rem,6.5rem)]">
            <span className="rise block">{first}</span>
            <span className="rise block [animation-delay:0.25s]">{second}</span>
          </h1>
          <div className="rise [animation-delay:0.4s]">
            <p className="max-w-[27rem] text-[17px] leading-relaxed text-pretty text-muted-foreground">{text}</p>
            <div className="mt-7 flex flex-wrap gap-3">{buttons}</div>
          </div>
        </div>
        {children}
      </Frame>
    </section>
  );
}
