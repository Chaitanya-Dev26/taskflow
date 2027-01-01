import { LINKS } from "@/lib/links";
import { ArrowRight } from "lucide-react";
import { Dashboard } from "../dashboard/dashboard";
import { ButtonLink } from "../ui/button";
import { Container } from "../ui/layout";
import { Beams } from "./beams";

export function Hero() {
  return (
    <section className="relative isolate -mt-[4.75rem] overflow-x-clip pt-44 sm:pt-52">
      <div className="absolute inset-x-0 top-0 -z-10 h-[52rem]">
        <Beams />
      </div>
      <Container>
        <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
          <h1 className="rise headline shine text-[3.1rem] text-balance sm:text-[4.75rem] lg:text-[6rem]">
            Background jobs that survive crashes
          </h1>
          <p className="rise mt-5 max-w-[35rem] text-[17px] leading-relaxed text-pretty text-muted-foreground [animation-delay:0.08s] sm:text-lg">
            TaskFlow runs the slow work behind your app: emails, invoices, reports. If a worker dies halfway, another one picks
            the job up.
          </p>
          <div className="rise mt-9 flex flex-wrap justify-center gap-3 [animation-delay:0.16s]">
            <ButtonLink href="#pricing" variant="primary">
              Get early access <ArrowRight />
            </ButtonLink>
            <ButtonLink href={LINKS.integration}>Read the docs</ButtonLink>
          </div>
        </div>

        <div id="dashboard" className="rise relative mt-16 [animation-delay:0.28s] sm:mt-24">
          <div aria-hidden className="absolute -inset-x-10 -top-40 h-80 bg-[radial-gradient(50%_50%_at_50%_50%,rgb(255_255_255/0.17),transparent)]" />
          <div className="relative rounded-[22px] border border-white/10 bg-white/[0.04] p-1.5 shadow-[0_-1px_0_rgb(255_255_255/0.35),0_40px_120px_-30px_rgb(255_255_255/0.14)] backdrop-blur-sm sm:p-2">
            <Dashboard />
          </div>
        </div>
      </Container>
    </section>
  );
}
