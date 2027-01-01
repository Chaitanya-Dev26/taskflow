import type { ReactNode } from "react";
import { Crosses, Frame } from "./ui/layout";

/**
 * Made-up companies that hold the place until there are real customers. This list is the only
 * thing to change then.
 */
const CUSTOMERS: { name: string; mark: ReactNode; type: string }[] = [
  {
    name: "nimbrel",
    mark: <path d="M3 18a9 9 0 0 1 18 0M8 18a4 4 0 0 1 8 0" strokeWidth="2.6" />,
    type: "font-display text-[21px] font-semibold tracking-[-0.055em]",
  },
  {
    name: "Hexlane",
    mark: <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4ZM12 8.5v7" strokeWidth="2" />,
    type: "font-mono text-[14px] font-medium tracking-[0.1em] uppercase",
  },
  {
    name: "Ostrevia",
    mark: <path d="M11 4a8.5 8.5 0 1 0 9 9h-9ZM14.5 2.8v6.7h6.7a7 7 0 0 0-6.7-6.7Z" fill="currentColor" stroke="none" />,
    type: "font-serif text-[21px] tracking-[-0.02em] italic",
  },
  {
    name: "Tavorell",
    mark: <path d="M1.5 19 9 5.5l4.2 7.6L15.6 9l6.9 10Z" fill="currentColor" stroke="none" />,
    type: "text-[18px] font-bold tracking-[-0.045em]",
  },
  {
    name: "Brontide",
    mark: <path d="M2.5 13h3l2.6-7 4.3 13 3.4-10 1.9 4h3.8" strokeWidth="2.1" />,
    type: "font-display text-[14px] font-medium tracking-[0.16em] uppercase",
  },
  {
    name: "vondrel",
    mark: <path d="M2.5 5h5.6L12 13l3.9-8h5.6L12 20.5Z" fill="currentColor" stroke="none" />,
    type: "text-[19px] font-medium tracking-[-0.06em]",
  },
];

export function Customers() {
  return (
    <section aria-label="Customers" className="border-t">
      <Frame>
        <Crosses />
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3 lg:grid-cols-[1.55fr_repeat(6,1fr)]">
          <h2 className="col-span-full flex items-center bg-background px-5 py-7 text-[15px] leading-snug text-muted-foreground sm:px-10 lg:col-span-1">
            Trusted by teams whose work can’t wait
          </h2>
          {CUSTOMERS.map(({ name, mark, type }) => (
            <div key={name} className="flex h-24 items-center justify-center gap-2 bg-background text-[#9a9a9a] transition-colors duration-300 hover:text-foreground lg:h-auto lg:min-h-28">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-[19px] shrink-0">
                {mark}
              </svg>
              <span className={type}>{name}</span>
            </div>
          ))}
        </div>
      </Frame>
    </section>
  );
}
