"use client";

import { cn } from "@/lib/utils";
import { ChevronsUpDown } from "lucide-react";
import { useEffect, useState } from "react";

export type Chapter = { title: string; topics: { id: string; name: string }[] };

/** The id of the topic that is being read. */
function useReading(chapters: Chapter[]): string {
  const [reading, setReading] = useState(chapters[0].topics[0].id);

  useEffect(() => {
    // A topic counts as read while it crosses the upper part of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((e) => e.isIntersecting);
        if (entry) setReading(entry.target.id);
      },
      { rootMargin: "-15% 0px -75%" },
    );
    for (const { topics } of chapters) for (const { id } of topics) observer.observe(document.getElementById(id)!);
    return () => observer.disconnect();
  }, [chapters]);
  return reading;
}

/** On small screens: a bar with the topic that is being read, to go to any other one. */
export function DocsPicker({ chapters }: { chapters: Chapter[] }) {
  const reading = useReading(chapters);
  return (
    <div className="sticky top-16 z-30 p-2 lg:hidden">
      <label className="relative block">
        <span className="sr-only">Go to a topic</span>
        <select
          value={reading}
          onChange={(e) => (location.hash = e.target.value)}
          className="h-11 w-full appearance-none rounded-xl border bg-background/80 px-4 text-sm font-medium backdrop-blur-xl"
        >
          {chapters.map(({ title, topics }) => (
            <optgroup key={title} label={title}>
              {topics.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronsUpDown className="pointer-events-none absolute top-3.5 right-4 size-4 text-subtle" aria-hidden />
      </label>
    </div>
  );
}

/** The list on the left. It marks the topic that is being read. */
export function DocsNav({ chapters }: { chapters: Chapter[] }) {
  const reading = useReading(chapters);
  return (
    <nav aria-label="Docs" className="sticky top-20 max-h-[calc(100dvh-5rem)] overflow-y-auto py-12 pr-6 pl-10">
      {chapters.map(({ title, topics }) => (
        <div key={title} className="mb-9 last:mb-0">
          <h2 className="text-[13px] font-medium">{title}</h2>
          <ul className="mt-3 border-l">
            {topics.map(({ id, name }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={id === reading ? "location" : undefined}
                  className={cn(
                    "-ml-px block border-l py-1.5 pl-4 text-sm transition-colors",
                    id === reading ? "border-foreground" : "border-transparent text-subtle hover:text-foreground",
                  )}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
