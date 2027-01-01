import type { ReactNode } from "react";

/** One topic. Menus and other pages link to its id. */
export const Topic = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-24 border-b px-5 py-14 last:border-b-0 sm:px-10 sm:py-16 lg:scroll-mt-20 lg:px-14">
    <h2 className="font-display text-[28px] leading-tight tracking-[-0.035em]">{title}</h2>
    <div className="max-w-[44rem] [&>p]:mt-4 [&>p]:text-[16px] [&>p]:leading-[1.7] [&>p]:text-pretty [&>p]:text-muted-foreground">{children}</div>
  </section>
);

/** A name from the code inside a sentence. */
export const Name = ({ children }: { children: string }) => <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.84em] whitespace-nowrap text-foreground">{children}</code>;

/** Two columns: what you write or see, and what it means. */
export const Facts = ({ head, rows }: { head: [string, string]; rows: [ReactNode, ReactNode][] }) => (
  <div className="my-6 overflow-x-auto rounded-xl border">
    <table className="w-full text-left text-sm [&_td]:px-3.5 [&_td]:py-3 [&_th]:px-3.5 [&_th]:py-3 sm:[&_td]:px-[18px] sm:[&_th]:px-[18px]">
      <thead>
        <tr className="border-b bg-card text-[13px] text-subtle [&>th]:font-normal">
          <th scope="col">{head[0]}</th>
          <th scope="col">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([left, right], i) => (
          <tr key={i} className="border-b align-top leading-relaxed last:border-b-0">
            <td className="font-mono text-xs leading-[inherit] whitespace-nowrap sm:text-[13px]">{left}</td>
            <td className="text-muted-foreground">{right}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
