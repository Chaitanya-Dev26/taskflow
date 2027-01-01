import { Dashboard } from "../dashboard/dashboard";
import { StartButtons } from "../ui/button";
import { Opening } from "../ui/opening";

export function Hero() {
  return (
    <Opening
      title={["Background jobs.", "Done."]}
      text="TaskFlow runs the payments, emails and reports behind your product. When a server goes down, your jobs still finish."
      buttons={<StartButtons />}
    >
      <div id="dashboard" className="rise relative scroll-mt-24 px-2 pb-14 [animation-delay:0.55s] sm:px-4 sm:pb-20">
        <div aria-hidden className="pointer-events-none absolute -inset-x-10 -top-32 h-72 bg-[radial-gradient(50%_50%_at_50%_50%,rgb(255_255_255/0.13),transparent)]" />
        <div className="relative rounded-[22px] border border-white/10 bg-white/[0.04] p-1.5 shadow-[0_-1px_0_rgb(255_255_255/0.35),0_40px_120px_-30px_rgb(255_255_255/0.14)] backdrop-blur-sm sm:p-2">
          <Dashboard />
        </div>
      </div>
    </Opening>
  );
}
