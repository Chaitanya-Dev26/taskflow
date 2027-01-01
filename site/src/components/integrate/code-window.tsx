import { SAMPLES } from "@/lib/samples";
import { cn } from "@/lib/utils";
import { Play } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { Code } from "../ui/code";
import { CopyButton } from "../ui/copy-button";
import { useTabs } from "../ui/use-tabs";

/** All samples get the height of the longest one, so the page never moves. */
const LINES = Math.max(...SAMPLES.flatMap((group) => group.samples.map((s) => s.code.split("\n").length)));

/** The code for one language, with a tab for each framework. */
export function CodeWindow({ group, onRun }: { group: (typeof SAMPLES)[number]; onRun: () => void }) {
  const [active, setActive] = useState(0);
  const frameworks = useTabs(group.samples.length, active, setActive);
  const { code, language, label } = group.samples[active];
  const hasTabs = group.samples.length > 1;

  return (
    <>
      <div className="flex h-14 items-center justify-between gap-4 border-b pr-3 pl-3 sm:pl-8">
        {hasTabs ? (
          <div {...frameworks.list} aria-label="Framework" className="flex h-full min-w-0 items-center gap-1 overflow-x-auto">
            {group.samples.map((sample, i) => (
              <button
                key={sample.label}
                {...frameworks.tab(i)}
                className={cn(
                  "h-8 rounded-lg px-2.5 text-[13px] whitespace-nowrap outline-offset-[-2px] transition-colors",
                  i === active ? "bg-muted" : "text-subtle hover:text-foreground",
                )}
              >
                {sample.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="pl-2 text-[13px] text-subtle">Plain HTTP, nothing to install</span>
        )}
        <div className="flex shrink-0 items-center gap-2">
          <CopyButton key={code} text={code} className="h-9 rounded-lg max-sm:px-2.5 max-sm:[&_span]:sr-only" />
          <Button size="sm" variant="primary" onClick={onRun}>
            <Play className="fill-current" /> Run
          </Button>
        </div>
      </div>
      <pre
        {...(hasTabs ? frameworks.panel : { role: "region", "aria-label": `Code for ${label}` })}
        tabIndex={0}
        className="overflow-x-auto py-6 font-mono text-[13px] leading-[1.7] outline-offset-[-2px]"
        style={{ minHeight: `calc(${LINES}lh + 3rem)` }}
      >
        <Code
          key={code}
          code={code}
          language={language}
          className="appear [counter-reset:line]"
          lineClassName="pr-6 [counter-increment:line] before:mr-5 before:inline-block before:w-9 before:text-right before:text-[#4a4a4a] before:content-[counter(line)] sm:before:mr-7 sm:before:w-14"
        />
      </pre>
    </>
  );
}
