import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/icons";
import { JobField } from "@/components/ui/job-field";
import { Frame } from "@/components/ui/layout";
import { Link } from "@/components/ui/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="relative isolate min-h-dvh">
      <JobField className="absolute inset-0 -z-10" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(48rem_26rem_at_30%_60%,#000_45%,transparent)]" />
      <Frame className="flex min-h-dvh flex-col justify-between px-5 py-8 sm:px-10 sm:py-10">
        <Link href="/" aria-label="TaskFlow, home" className="self-start">
          <Logo />
        </Link>
        <div>
          <h1 className="headline text-[clamp(2.9rem,7vw,6rem)]">
            This page got lost.
            <span className="block text-subtle">Your jobs didn’t.</span>
          </h1>
          <div className="mt-10 flex flex-wrap gap-3">
            <ButtonLink href="/" variant="primary">
              Go home
            </ButtonLink>
            <ButtonLink href="/docs">Read the docs</ButtonLink>
          </div>
        </div>
      </Frame>
    </main>
  );
}
