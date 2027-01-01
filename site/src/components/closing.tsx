import { LINKS } from "@/lib/links";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "./ui/button";
import { Container } from "./ui/layout";

export function Closing() {
  return (
    <section className="relative overflow-clip pt-32 pb-64 sm:pt-44 sm:pb-80">
      <div aria-hidden className="horizon absolute top-[calc(100%-11rem)] left-1/2 aspect-square w-[320vw] -translate-x-1/2 sm:top-[calc(100%-15rem)] sm:w-[190vw]" />
      <Container className="relative flex flex-col items-center text-center">
        <h2 className="enter headline shine text-[3.1rem] text-balance sm:text-[5.5rem]">Make your next crash boring</h2>
        <p className="enter mt-5 max-w-md text-[17px] leading-relaxed text-balance text-muted-foreground sm:text-lg">
          Hand the slow work to TaskFlow, and get back to your app.
        </p>
        <div className="enter mt-9 flex flex-wrap justify-center gap-3">
          <ButtonLink href="#pricing" variant="primary">
            Get early access <ArrowRight />
          </ButtonLink>
          <ButtonLink href={LINKS.integration}>Read the docs</ButtonLink>
        </div>
      </Container>
    </section>
  );
}
