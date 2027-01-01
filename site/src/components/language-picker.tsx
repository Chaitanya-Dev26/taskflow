"use client";

import { highlightLines, type Token } from "@/lib/highlight";
import { SAMPLES } from "@/lib/samples";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { CopyButton } from "./ui/copy-button";
import { BrandIcon } from "./ui/icons";
import { LitEdge } from "./ui/layout";
import { useTabs } from "./ui/use-tabs";

const LONGEST = Math.max(...SAMPLES.flatMap((g) => g.samples.map((s) => s.code.split("\n").length)));

const tone: Record<Token["kind"], string> = {
  plain: "text-code",
  comment: "text-subtle",
  string: "text-foreground",
  keyword: "text-subtle",
};

/** Choose a language, then a framework, and the code below changes with it. */
export function LanguagePicker() {
  const [language, setLanguage] = useState(0);
  const [framework, setFramework] = useState(0);
  const { via, samples } = SAMPLES[language];
  const sample = samples[framework];

  const languages = useTabs(SAMPLES.length, language, (i) => {
    setLanguage(i);
    setFramework(0);
  });
  const frameworks = useTabs(samples.length, framework, setFramework);

  return (
    <div>
      <div
        {...languages.list}
        aria-label="Language"
        className="mx-auto grid max-w-[52rem] grid-cols-4 gap-2.5 sm:grid-cols-8 sm:gap-3"
      >
        {SAMPLES.map((group, i) => (
          <button
            key={group.label}
            {...languages.tab(i)}
            className={cn(
              "key group flex aspect-square flex-col items-center justify-center gap-2.5 rounded-2xl text-xs transition-colors duration-200",
              i === language ? "key-on text-foreground" : "text-subtle hover:text-foreground",
            )}
          >
            <BrandIcon name={group.icon} className="size-6 transition-transform duration-200 group-hover:-translate-y-0.5" />
            {group.label}
          </button>
        ))}
      </div>

      <div {...languages.panel} className="relative mt-8 rounded-2xl border bg-card sm:mt-10">
        <LitEdge />
        <div className="flex h-14 items-center justify-between gap-4 border-b pr-3 pl-2">
          <div {...frameworks.list} aria-label="Framework" className="flex h-full items-center gap-1 overflow-x-auto">
            {samples.map((s, i) => (
              <button
                key={s.label}
                {...frameworks.tab(i)}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors outline-offset-[-2px]",
                  i === framework ? "bg-muted text-foreground" : "text-subtle hover:text-foreground",
                )}
              >
                <BrandIcon name={s.icon} className="size-3.5" />
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden text-[13px] text-subtle sm:block">Uses the {via}</span>
            <CopyButton key={sample.code} text={sample.code} className="max-sm:px-2 max-sm:[&_span]:sr-only" />
          </div>
        </div>
        <pre
          {...frameworks.panel}
          tabIndex={0}
          className="overflow-x-auto py-5 font-mono text-[13px] leading-[1.75] outline-offset-[-2px]"
          style={{ minHeight: `calc(${LONGEST}lh + 2.5rem)` }}
        >
          <code key={sample.code} className="appear block w-max min-w-full [counter-reset:line] [tab-size:4]">
            {highlightLines(sample.code, sample.language).map((line, i) => (
              <span
                key={i}
                className="block pr-6 [counter-increment:line] before:mr-4 before:inline-block before:w-9 before:text-right before:text-border-strong before:content-[counter(line)] sm:before:mr-6 sm:before:w-12"
              >
                {line.map((t, j) => (
                  <span key={j} className={tone[t.kind]}>
                    {t.text}
                  </span>
                ))}
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
