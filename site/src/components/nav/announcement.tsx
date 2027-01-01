import { ArrowRight } from "lucide-react";

export function Announcement() {
  return (
    <a
      href="#mcp"
      className="group relative z-50 flex h-10 items-center justify-center gap-1.5 border-b bg-[linear-gradient(90deg,#000,#1b1b1b_50%,#000)] px-4 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <span>Coming soon:</span>
      <span className="font-medium text-foreground">an MCP server for your AI agents</span>
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </a>
  );
}
