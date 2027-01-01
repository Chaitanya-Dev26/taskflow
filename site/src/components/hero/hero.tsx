import { Dashboard } from "../dashboard/dashboard";
import { StartButtons } from "../ui/button";
import { JobField } from "../ui/job-field";
import { Frame } from "../ui/layout";

export function Hero() {
  return (
    <section className="relative isolate -mt-[4.75rem] overflow-clip">
      <JobField className="absolute inset-x-0 top-0 -z-10 h-[50rem] [mask-image:linear-gradient(black_50%,transparent)]" />
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[50rem] bg-[radial-gradient(56rem_24rem_at_38%_24rem,#000_45%,transparent),radial-gradient(27rem_12rem_at_79%_24rem,#000_45%,transparent)]" />
      <Frame>
        <div className="grid items-end gap-x-14 gap-y-8 px-5 pt-40 pb-14 sm:px-10 sm:pt-52 lg:grid-cols-[1fr_22.5rem] lg:pb-16">
          <h1 className="headline text-[12.6vw] whitespace-nowrap sm:text-[clamp(4.5rem,11.4vw,6.25rem)] lg:text-[clamp(4rem,12.5vw-3.75rem,6.5rem)]">
            <span className="rise block">Background jobs.</span>
            <span className="rise block [animation-delay:0.25s]">Done.</span>
          </h1>
          <div className="rise [animation-delay:0.4s]">
            <p className="max-w-[27rem] text-[17px] leading-relaxed text-pretty text-muted-foreground">
              TaskFlow runs the payments, emails and reports behind your product. When a server goes down, your jobs still finish.
            </p>
            <StartButtons className="mt-7" />
          </div>
        </div>

        <div id="dashboard" className="rise relative scroll-mt-24 px-2 pb-14 [animation-delay:0.55s] sm:px-4 sm:pb-20">
          <div aria-hidden className="absolute -inset-x-10 -top-32 h-72 bg-[radial-gradient(50%_50%_at_50%_50%,rgb(255_255_255/0.13),transparent)]" />
          <div className="relative rounded-[22px] border border-white/10 bg-white/[0.04] p-1.5 shadow-[0_-1px_0_rgb(255_255_255/0.35),0_40px_120px_-30px_rgb(255_255_255/0.14)] backdrop-blur-sm sm:p-2">
            <Dashboard />
          </div>
        </div>
      </Frame>
    </section>
  );
}
