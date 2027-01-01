import { MenuAnchor } from "./menu-anchor";
import type { MenuItem } from "./menus";

/** One line of a menu, used on desktop and on phones. */
export function MenuLink({ item, onChoose }: { item: MenuItem; onChoose: () => void }) {
  const Icon = item.icon;
  return (
    <MenuAnchor
      href={item.href}
      scenario={item.scenario}
      onChoose={onChoose}
      className="group flex items-center gap-3.5 rounded-xl p-3 transition-colors hover:bg-raised"
    >
      <span className="key flex size-10 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground transition-colors group-hover:text-foreground">
        <Icon className="size-[18px]" strokeWidth={1.6} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{item.title}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-subtle">{item.text}</span>
      </span>
    </MenuAnchor>
  );
}
