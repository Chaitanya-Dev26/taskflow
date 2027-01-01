import { BRANDS, type Brand } from "@/lib/brands";
import type { SVGProps } from "react";

export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden {...props}>
      <path d="M3 4.5h6M3 8h10M3 11.5h4" />
      <circle cx="12" cy="4.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-display text-[19px] leading-none font-medium tracking-[-0.04em]">
      <LogoMark className="size-6" />
      TaskFlow
    </span>
  );
}

/** Marks what isn't there yet. */
export const Soon = () => (
  <span className="label rounded-full border border-border-strong px-1.5 py-1 text-[9px] text-muted-foreground">Soon</span>
);

export function BrandIcon({ name, ...props }: { name: Brand } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d={BRANDS[name]} />
    </svg>
  );
}
