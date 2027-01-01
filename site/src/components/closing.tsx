import { StartButtons } from "./ui/button";
import { JobField } from "./ui/job-field";
import { Crosses, Frame } from "./ui/layout";

export function Closing() {
  return (
    <section className="relative isolate border-t">
      <JobField className="absolute inset-0 -z-10" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(48rem_22rem_at_32%_52%,#000_45%,transparent)]" />
      <Frame>
        <Crosses />
        <div className="px-5 py-32 sm:px-10 sm:py-44">
          <h2 className="headline text-[clamp(2.9rem,7vw,6rem)]">
            You build the product.
            <span className="block text-subtle">We’ll finish the jobs.</span>
          </h2>
          <StartButtons className="mt-11" />
        </div>
      </Frame>
    </section>
  );
}
