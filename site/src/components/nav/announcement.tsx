import { ArrowRight } from "lucide-react";
import { Link } from "../ui/link";

export function Announcement() {
  return (
    <Link
      href="/#mcp"
      className="group relative z-50 flex h-10 items-center justify-center gap-2 border-b bg-background px-4 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <span className="rounded-[5px] bg-foreground px-1.5 py-0.5 text-[11px] font-medium text-background">New</span>
      <span>
        <span className="font-medium text-foreground">TaskFlow MCP.</span> Run your jobs by asking
      </span>
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
