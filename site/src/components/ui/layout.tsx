import { cn } from "@/lib/utils";
import type { HTMLAttributes, ReactNode } from "react";

/** The page is one drawing: two thin lines run from top to bottom, and everything sits between them. */
export function Frame({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("relative mx-auto w-full max-w-[1280px] sm:w-[calc(100%-3rem)] sm:border-x", className)} {...props} />;
}

/** Marks where the lines of the page cross. Goes into a Frame. */
export const Crosses = () => (
  <>
    <Cross className="left-0" />
    <Cross className="left-full" />
  </>
);

const Cross = ({ className }: { className: string }) => (
  <span
    aria-hidden
    className={cn(
      "pointer-events-none absolute top-0 z-10 hidden size-[11px] -translate-1/2 before:absolute before:inset-x-0 before:top-[5px] before:h-px before:bg-[#6a6a6a] after:absolute after:inset-y-0 after:left-[5px] after:w-px after:bg-[#6a6a6a] sm:block",
      className,
    )}
  />
);

/** A title in white, and what it means for you in grey right after it. */
function Heading({ title, children, as: Tag = "h2", className }: { title: string; children?: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <div className={className}>
      <Tag className="heading">{title}</Tag>
      {children && <p className="heading text-subtle">{children}</p>}
    </div>
  );
}

/** The top of every other page. The home page and the launch page have an Opening. */
export const PageTop = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  // It starts behind the menu, so the two lines run up to the top of the page.
  <Frame className="-mt-[4.75rem] pt-[4.75rem]">
    <div className="px-5 pt-24 pb-14 sm:px-10 sm:pt-32 sm:pb-20">
      <Heading as="h1" title={title} className="[--heading-size:clamp(2.25rem,1.3rem+3.6vw,4rem)]">
        {text}
      </Heading>
      {children}
    </div>
  </Frame>
);

/** A part of the page, with its heading on top and a link or button next to it. */
export function Section({ id, title, text, action, children }: { id: string; title: string; text: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="border-t">
      <Frame>
        <Crosses />
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-7 px-5 pt-24 pb-12 sm:px-10 sm:pt-32 sm:pb-14">
          <Heading title={title} className="max-w-[66rem]">
            {text}
          </Heading>
          {action}
        </div>
        {children}
      </Frame>
    </section>
  );
}
