"use client";

import { SIGN_IN, SIGN_UP } from "@/lib/accounts";
import { Menu as MenuIcon, Plus, X } from "lucide-react";
import { useRef } from "react";
import { ButtonLink } from "../ui/button";
import { Logo } from "../ui/icons";
import { Link } from "../ui/link";
import { MenuLink } from "./menu-link";
import { MENUS, PAGES } from "./menus";

const iconButton = "flex size-10 items-center justify-center rounded-lg border border-border-strong";

/** A full-screen menu. The dialog element keeps the focus inside and closes on Escape by itself. */
export function PhoneMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Open menu" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className={iconButton}>
        <MenuIcon className="size-[18px]" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col bg-background text-foreground open:flex"
      >
        <div className="flex h-[4.75rem] shrink-0 items-center justify-between border-b pr-5 pl-6">
          <Logo />
          <button type="button" aria-label="Close menu" onClick={close} className={iconButton}>
            <X className="size-[18px]" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-6 py-2">
          {MENUS.map((menu) => (
            <details key={menu.label} name="phone-menu" className="group border-b">
              <summary className="heading flex cursor-pointer list-none items-center justify-between py-5 [&::-webkit-details-marker]:hidden">
                {menu.label}
                <Plus className="size-5 text-subtle transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <ul className="-mx-3 pb-4">
                {menu.items.map((item) => (
                  <li key={item.title}>
                    <MenuLink item={item} onChoose={close} />
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {PAGES.map((page) => (
            <Link key={page.label} href={page.href} onClick={close} className="heading block border-b py-5">
              {page.label}
            </Link>
          ))}
        </nav>
        <div className="grid shrink-0 grid-cols-2 gap-3 border-t p-5">
          <ButtonLink href={SIGN_IN} onClick={close}>
            Sign in
          </ButtonLink>
          <ButtonLink href={SIGN_UP} onClick={close} variant="primary">
            Start free
          </ButtonLink>
        </div>
      </dialog>
    </div>
  );
}
