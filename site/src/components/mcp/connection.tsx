import { BrandIcon } from "../ui/icons";
import { CALL, CHANGE, REPLY } from "./play";

const TRIP = CHANGE - CALL;

/** The MCP connection between the two windows. Claude's call runs along it, and the reply comes back. */
export function Connection({ time }: { time: number }) {
  const trip = time >= CALL && time < CHANGE ? "call" : time >= REPLY - TRIP && time < REPLY ? "reply" : undefined;
  return (
    <div aria-hidden className="relative flex h-[4.5rem] items-center justify-center lg:h-auto">
      <span className="absolute inset-y-0 w-px bg-border-strong lg:inset-x-0 lg:inset-y-auto lg:h-px lg:w-auto" />
      {trip && (
        <span
          key={trip}
          className={`travel absolute inset-y-0 flex items-end [--from:0_-100%] lg:inset-x-0 lg:inset-y-auto lg:justify-end lg:[--from:-100%_0] ${trip === "reply" ? "[animation-direction:reverse]" : ""}`}
          style={{ animationDuration: `${TRIP}ms` }}
        >
          <span className="size-[5px] bg-foreground" />
        </span>
      )}
      <span className="key relative flex size-9 items-center justify-center rounded-[10px]">
        <BrandIcon name="modelcontextprotocol" className="size-4" />
      </span>
    </div>
  );
}
