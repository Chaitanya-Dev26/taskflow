"use client";

import type { Language } from "@/lib/highlight";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Code } from "../ui/code";
import { CopyButton } from "../ui/copy-button";
import { useTabs } from "../ui/use-tabs";

export type Snippet = { label: string; language: Language; code: string };

/** One piece of code, or the same thing in several languages. */
export function CodeBlock({ snippets }: { snippets: Snippet[] }) {
  const [active, setActive] = useState(0);
  const tabs = useTabs(snippets.length, active, setActive);
  const { label, language, code } = snippets[active];
  const hasTabs = snippets.length > 1;
  return (
    <div className="my-6 overflow-hidden rounded-xl border bg-card">
      <div className="flex h-12 items-center justify-between border-b pr-2 pl-2">
        {hasTabs ? (
          <div {...tabs.list} aria-label="Language" className="flex min-w-0 gap-1 overflow-x-auto">
            {snippets.map((snippet, i) => (
              <button
                key={snippet.label}
                {...tabs.tab(i)}
                className={cn(
                  "h-8 rounded-lg px-2.5 text-[13px] whitespace-nowrap outline-offset-[-2px] transition-colors",
                  i === active ? "bg-muted" : "text-subtle hover:text-foreground",
                )}
              >
                {snippet.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2.5 text-[13px] text-subtle">{label}</span>
        )}
        <CopyButton key={code} text={code} className="shrink-0 border-transparent bg-transparent hover:border-transparent" />
      </div>
      <pre
        {...(hasTabs ? tabs.panel : { role: "group", "aria-label": label })}
        tabIndex={0}
        className="overflow-x-auto px-[18px] py-4 font-mono text-[13px] leading-[1.7] outline-offset-[-2px]"
      >
        <Code code={code} language={language} />
      </pre>
    </div>
  );
}
