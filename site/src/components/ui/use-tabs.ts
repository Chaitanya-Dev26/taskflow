import { useId, type KeyboardEvent } from "react";

/** Props for an accessible row of tabs that share one panel. Arrow keys, Home and End move between them. */
export function useTabs(count: number, active: number, onChange: (index: number) => void) {
  const id = useId();

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const moves: Record<string, number> = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: count - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = (moves[e.key] + count) % count;
    onChange(next);
    document.getElementById(`${id}-${next}`)?.focus();
  }

  return {
    list: { role: "tablist", onKeyDown } as const,
    tab: (index: number) =>
      ({
        type: "button",
        role: "tab",
        id: `${id}-${index}`,
        "aria-controls": `${id}-panel`,
        "aria-selected": index === active,
        tabIndex: index === active ? 0 : -1,
        onClick: () => onChange(index),
      }) as const,
    panel: { role: "tabpanel", id: `${id}-panel`, "aria-labelledby": `${id}-${active}` } as const,
  };
}
