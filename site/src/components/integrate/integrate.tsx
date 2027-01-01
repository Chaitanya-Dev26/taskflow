"use client";

import { SAMPLES } from "@/lib/samples";
import { cn } from "@/lib/utils";
import { useRef, useState } from "react";
import { ButtonLink } from "../ui/button";
import { BrandIcon } from "../ui/icons";
import { Section } from "../ui/layout";
import { useTabs } from "../ui/use-tabs";
import { CodeWindow } from "./code-window";
import { Delivery } from "./delivery";
import { useDelivery } from "./use-delivery";

/** Choose a language, run its code, and watch the email go out. */
export function Integrate() {
  const ref = useRef<HTMLDivElement>(null);
  const [language, setLanguage] = useState(0);
  const languages = useTabs(SAMPLES.length, language, setLanguage);
  const { ms, run } = useDelivery(ref);

  return (
    <Section id="integrate" title="Live by tonight." text="Add a few lines to the code you already have." action={<ButtonLink href="/docs">Read the docs</ButtonLink>}>
      <div {...languages.list} aria-label="Language" className="flex overflow-x-auto border-t">
        {SAMPLES.map(({ label, icon }, i) => (
          <button
            key={label}
            {...languages.tab(i)}
            className={cn(
              "flex h-14 min-w-max flex-1 items-center justify-center gap-2.5 border-r px-5 text-[13px] outline-offset-[-2px] transition-[color,background-color,box-shadow] last:border-r-0",
              i === language ? "bg-raised shadow-[inset_0_-1px_0_var(--foreground)]" : "text-subtle hover:text-foreground",
            )}
          >
            <BrandIcon name={icon} className="size-3.5" /> {label}
          </button>
        ))}
      </div>
      <div ref={ref} className="grid border-t lg:grid-cols-[1fr_25rem]">
        <div {...languages.panel} className="min-w-0">
          <CodeWindow key={language} group={SAMPLES[language]} onRun={run} />
        </div>
        <Delivery ms={ms} />
      </div>
    </Section>
  );
}
