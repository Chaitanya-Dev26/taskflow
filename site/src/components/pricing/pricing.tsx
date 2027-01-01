import { LINKS } from "@/lib/links";
import { ArrowRight, Check } from "lucide-react";
import { LitEdge, Section, SectionHeader, textLink } from "../ui/layout";
import { EarlyAccessForm } from "./early-access-form";

const INCLUDED = [
  "Every feature on this page",
  "No servers to look after",
  "SDKs for Node.js and Python, HTTP for the rest",
  "The MCP server, as soon as it's ready",
];

export function Pricing() {
  return (
    <Section id="pricing">
      <SectionHeader centered title="Be one of the first">
        Hosted TaskFlow is on its way. There are no prices yet, so for now there is just one plan.
      </SectionHeader>

      <div className="enter relative mx-auto grid max-w-[62rem] rounded-3xl border bg-[radial-gradient(80%_120%_at_50%_0%,#1a1a1a,#070707)] md:grid-cols-2">
        <LitEdge />
        <div className="p-7 sm:p-10">
          <h3 className="title text-4xl">Early access</h3>
          <ul className="mt-7 grid gap-3.5">
            {INCLUDED.map((item) => (
              <li key={item} className="flex gap-3.5 text-[15px] text-muted-foreground">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-3" strokeWidth={3} aria-hidden />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-center border-t p-7 sm:p-10 md:border-t-0 md:border-l">
          <EarlyAccessForm />
        </div>
      </div>

      <p className="mt-8 text-center text-[15px] text-muted-foreground">
        Can&apos;t wait?{" "}
        <a href={LINKS.integration} className={`${textLink} inline-flex items-center gap-1`}>
          Run it on your own server today <ArrowRight className="size-3.5" aria-hidden />
        </a>
      </p>
    </Section>
  );
}
