import { cn } from "@/lib/utils";
import { ArrowUp, CircleCheck, LoaderCircle } from "lucide-react";
import { BrandIcon } from "../ui/icons";
import { Pane } from "./pane";
import { answeredAt, CALL, REPLY, type Moment } from "./play";
import { SCENES } from "./scenes";

type Props = {
  now: Moment;
  typed: string;
  onSend: () => void;
  onPick: (scene: number) => void;
};

/** Claude Code at work, with TaskFlow connected. */
export function ClaudeCode({ now, typed, onSend, onPick }: Props) {
  const { prompt, tool, answer } = SCENES[now.scene];
  const sent = now.time >= 0;
  const answered = answeredAt(now);
  const sign = <span className="text-subtle">❯</span>;

  return (
    <Pane className="h-96 pb-5 sm:h-[23.25rem]">
      <div className="flex min-h-0 flex-1 flex-col font-mono text-[13px]">
        <p className="mt-3.5 flex h-8 items-center gap-2.5 text-subtle">
          <BrandIcon name="claudecode" fillRule="evenodd" className="size-9" /> Claude Code
        </p>

        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden leading-5">
          {sent && (
            <p className="appear flex gap-2">
              {sign} {prompt}
            </p>
          )}
          {now.time >= CALL && (
            <p className="appear flex items-center gap-2 text-subtle">
              {now.time < REPLY ? <LoaderCircle className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden /> : <CircleCheck className="size-3.5 shrink-0" aria-hidden />}
              taskflow - {tool} (MCP)
            </p>
          )}
          {answered > 0 && (
            <p className="text-pretty">
              {answer.slice(0, answered)}
              {/* The rest already takes its place, so no word jumps to the next line while it is written. */}
              <span className="invisible">{answer.slice(answered)}</span>
            </p>
          )}
        </div>

        <div className="flex h-11 shrink-0 items-center gap-2 rounded-xl border bg-card pr-1.5 pl-3.5">
          {sign}
          {/* A prompt that is too long shows its end, where the cursor is. */}
          <span aria-hidden className="flex min-w-0 flex-1 justify-end overflow-hidden whitespace-nowrap">
            <span className="mr-auto flex shrink-0 items-center">
              {!sent && typed}
              <span className="ml-px h-4 w-px bg-foreground" />
            </span>
          </span>
          <button
            type="button"
            aria-label={sent ? "Ask the next question" : "Send"}
            onClick={onSend}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div role="group" aria-label="Try a question" className="mt-2.5 flex shrink-0 flex-wrap gap-1.5">
        {SCENES.map(({ label }, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={i === now.scene}
            onClick={() => onPick(i)}
            className={cn(
              "h-7 rounded-full border px-2.5 text-xs transition-colors max-[379px]:px-1.5",
              i === now.scene ? "border-subtle bg-muted text-foreground" : "text-muted-foreground hover:border-border-strong hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </Pane>
  );
}
