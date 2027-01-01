import { cn } from "@/lib/utils";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";

const variants = {
  primary: "bg-foreground text-background hover:bg-foreground/85",
  secondary: "border border-border-strong bg-background/50 text-foreground hover:border-subtle hover:bg-muted",
};
const sizes = {
  sm: "h-9 gap-2 rounded-lg px-3.5 text-[13px] [&_svg]:size-3.5",
  md: "h-12 gap-2 rounded-xl px-5 text-[15px] sm:px-6 [&_svg]:size-4",
};

type Look = { variant?: keyof typeof variants; size?: keyof typeof sizes };

const look = ({ variant = "secondary", size = "md" }: Look, className?: string) =>
  cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,opacity,transform] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35",
    variants[variant],
    sizes[size],
    className,
  );

export function ButtonLink({ variant, size, className, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & Look) {
  return <a className={look({ variant, size }, className)} {...props} />;
}

export function Button({ variant, size, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & Look) {
  return <button type="button" className={look({ variant, size }, className)} {...props} />;
}
