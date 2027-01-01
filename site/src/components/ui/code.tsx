import { highlightLines, type Language, type Token } from "@/lib/highlight";
import { cn } from "@/lib/utils";

const TONES: Record<Token["kind"], string> = {
  plain: "text-code",
  comment: "text-subtle",
  string: "text-foreground",
  keyword: "text-subtle",
};

/** Coloured code, one block per line. Goes into a pre element. */
export const Code = ({ code, language, className, lineClassName }: { code: string; language: Language; className?: string; lineClassName?: string }) => (
  <code className={cn("block w-max min-w-full [tab-size:4]", className)}>
    {highlightLines(code, language).map((line, i) => (
      <span key={i} className={cn("block min-h-[1lh]", lineClassName)}>
        {line.map((token, j) => (
          <span key={j} className={TONES[token.kind]}>
            {token.text}
          </span>
        ))}
      </span>
    ))}
  </code>
);
