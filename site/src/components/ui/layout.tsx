import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";

export function Container({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mx-auto w-full max-w-[1264px] px-5 sm:px-8", className)} {...props} />;
}

export function Section({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn("py-24 sm:py-36", className)} {...props}>
      <Container>{children}</Container>
    </section>
  );
}

/** A section's title and the sentence under it, centred or side by side. */
export function SectionHeader({
  title,
  children,
  icon,
  note,
  centered,
  className,
}: {
  title: string;
  children: ReactNode;
  icon?: ReactNode;
  note?: string;
  centered?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "enter mb-12 sm:mb-16",
        centered ? "mx-auto flex max-w-3xl flex-col items-center text-center" : "grid items-end gap-x-16 gap-y-5 lg:grid-cols-[3fr_2fr]",
        className,
      )}
    >
      {icon}
      {note && <span className="label mb-6 rounded-full border border-border-strong px-3 py-2 text-muted-foreground">{note}</span>}
      <h2 className="title shine text-[2.35rem] text-balance sm:text-6xl">{title}</h2>
      <p className={cn("text-[17px] leading-relaxed text-pretty text-muted-foreground", centered && "mt-5 max-w-xl text-balance")}>{children}</p>
    </div>
  );
}

/** A glossy app icon that lights up the space around it. */
export function GlowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="relative mb-9 flex size-20 items-center justify-center">
      <span className="absolute inset-[-120%] bg-[radial-gradient(closest-side,rgb(255_255_255/0.13),transparent)]" />
      <span className="absolute inset-[-14px] rounded-[32px] border border-white/[0.06]" />
      <span className="key-on absolute inset-0 rounded-[22px]" />
      <span className="absolute inset-x-3 top-0 h-1/2 rounded-t-[20px] bg-linear-to-b from-white/15 to-transparent" />
      <Icon className="relative size-8 text-white drop-shadow-[0_0_14px_rgb(255_255_255/0.55)]" strokeWidth={1.5} />
    </span>
  );
}

/** Light that travels around the edge of the box it is in. The box needs to be `relative`. */
export const LitEdge = () => <span aria-hidden className="lit-edge" />;

export const textLink =
  "text-foreground underline decoration-border-strong underline-offset-4 transition-colors hover:decoration-foreground";
