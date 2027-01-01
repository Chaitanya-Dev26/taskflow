import type { Brand } from "@/lib/brands";
import { BrandIcon } from "./ui/icons";

/**
 * What TaskFlow works with. There are no customers to show yet: once there are, this is the one
 * list to replace.
 */
const STACK: { name: string; icon: Brand }[] = [
  { name: "Node.js", icon: "nodedotjs" },
  { name: "TypeScript", icon: "typescript" },
  { name: "Python", icon: "python" },
  { name: "Next.js", icon: "nextdotjs" },
  { name: "PostgreSQL", icon: "postgresql" },
  { name: "Redis", icon: "redis" },
  { name: "Docker", icon: "docker" },
  { name: "FastAPI", icon: "fastapi" },
  { name: "Django", icon: "django" },
  { name: "Express", icon: "express" },
  { name: "Prometheus", icon: "prometheus" },
  { name: "Grafana", icon: "grafana" },
];

export function Logos() {
  return (
    <section className="pt-24 sm:pt-32">
      <h2 className="label text-center text-subtle">Works with the stack you already run</h2>
      <div className="mt-11 overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_18%,black_82%,transparent)] motion-reduce:[mask-image:none]">
        <div className="drift flex w-max hover:[animation-play-state:paused] motion-reduce:w-auto">
          <Row />
          <Row copy />
        </div>
      </div>
    </section>
  );
}

/** The list is drawn twice, so that when the first one has left the screen the second takes its place. */
function Row({ copy }: { copy?: boolean }) {
  return (
    <ul
      aria-hidden={copy}
      className={`flex shrink-0 items-center gap-x-14 gap-y-8 pr-14 motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:px-5 ${copy ? "motion-reduce:hidden" : ""}`}
    >
      {STACK.map(({ name, icon }) => (
        <li key={name} className="flex items-center gap-3 font-display text-[22px] font-medium tracking-[-0.035em] text-[#9b9b9b] transition-colors hover:text-foreground">
          <BrandIcon name={icon} className="size-[26px]" />
          {name}
        </li>
      ))}
    </ul>
  );
}
