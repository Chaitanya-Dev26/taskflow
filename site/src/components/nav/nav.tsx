"use client";

import { useScrolled } from "@/lib/hooks";
import { LINKS } from "@/lib/links";
import { cn } from "@/lib/utils";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ButtonLink } from "../ui/button";
import { BrandIcon, Logo } from "../ui/icons";
import { MenuArt } from "./menu-art";
import { MenuLink } from "./menu-link";
import { MENUS, PAGES, type Menu } from "./menus";
import { PhoneMenu } from "./phone-menu";

const navLink = "label flex h-9 items-center gap-1.5 rounded-lg px-3.5 transition-colors hover:bg-muted";

/** A wide bar at the top of the page that shrinks into a floating one on scroll. */
export function Nav() {
  const scrolled = useScrolled();
  return (
    <header className="sticky top-0 z-50 px-2 pt-2 sm:px-4 sm:pt-3">
      <div
        className={cn(
          "relative mx-auto flex items-center justify-between rounded-2xl border pr-2.5 pl-4 transition-[max-width,height,background-color,border-color,box-shadow] duration-300 sm:pl-5",
          scrolled ? "h-14 max-w-[1080px] bg-background/80 shadow-2xl shadow-black backdrop-blur-xl" : "h-16 max-w-[1232px] border-transparent",
        )}
      >
        <div className="flex items-center gap-7">
          <a href="#top" aria-label="TaskFlow, back to top">
            <Logo />
          </a>
          <Menus />
        </div>
        <div className="flex items-center gap-1.5">
          <a href={LINKS.repo} className={cn(navLink, "hidden gap-2 sm:flex")}>
            <BrandIcon name="github" className="size-4" /> GitHub
          </a>
          <ButtonLink href="#pricing" variant="primary" size="sm" className="label text-xs max-[400px]:hidden">
            Get early access
          </ButtonLink>
          <PhoneMenu />
        </div>
      </div>
    </header>
  );
}

/** Opens when pointed at, clicked, or reached with the keyboard. Escape closes it again. */
function Menus() {
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function openLater(label: string | null, delay: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(label), delay);
  }

  // A mouse has already opened the menu by pointing at it, so its click must not close it again.
  function onClick(e: MouseEvent, label: string) {
    clearTimeout(timer.current);
    const byMouse = (e.nativeEvent as PointerEvent).pointerType === "mouse";
    setOpen(open === label && !byMouse ? null : label);
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "Escape" || !open) return;
    setOpen(null);
    e.currentTarget.querySelector<HTMLElement>(`[aria-controls="menu-${open}"]`)?.focus();
  }

  return (
    <nav
      aria-label="Main"
      className="hidden lg:block"
      onKeyDown={onKeyDown}
      onPointerLeave={() => openLater(null, 180)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(null)}
    >
      <ul className="flex items-center">
        {MENUS.map((menu) => {
          const isOpen = open === menu.label;
          return (
            <li key={menu.label} onPointerEnter={(e) => e.pointerType === "mouse" && openLater(menu.label, open ? 0 : 70)}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`menu-${menu.label}`}
                onClick={(e) => onClick(e, menu.label)}
                className={cn(navLink, isOpen && "bg-muted")}
              >
                {menu.label}
                <ChevronDown className={cn("size-3.5 text-subtle transition-transform duration-200", isOpen && "-rotate-180")} />
              </button>
              <div
                id={`menu-${menu.label}`}
                className={cn(
                  "absolute top-full left-0 pt-3 transition-[opacity,transform,visibility] duration-200",
                  isOpen ? "visible opacity-100" : "invisible -translate-y-1.5 opacity-0",
                )}
              >
                <Panel menu={menu} onChoose={() => setOpen(null)} />
              </div>
            </li>
          );
        })}
        {PAGES.map((page) => (
          <li key={page.label} onPointerEnter={() => openLater(null, 70)}>
            <a href={page.href} className={navLink}>
              {page.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Panel({ menu, onChoose }: { menu: Menu; onChoose: () => void }) {
  return (
    <div className="grid w-[58rem] grid-cols-[1fr_18rem] gap-3 rounded-2xl border bg-[#050505] p-3 shadow-2xl shadow-black">
      <ul className="grid grid-cols-2 content-start gap-1">
        {menu.items.map((item) => (
          <li key={item.title}>
            <MenuLink item={item} onChoose={onChoose} />
          </li>
        ))}
      </ul>
      <a href={menu.card.href} onClick={onChoose} className="key group flex flex-col rounded-xl p-2.5">
        <MenuArt art={menu.card.art} />
        <span className="mt-3.5 flex items-center gap-1.5 px-1.5 text-sm font-medium">
          {menu.card.title}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
        <span className="mt-1 px-1.5 pb-1.5 text-[13px] leading-relaxed text-pretty text-muted-foreground">{menu.card.text}</span>
      </a>
    </div>
  );
}
