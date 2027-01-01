import { LINKS } from "@/lib/links";
import { ArrowRight, Plug } from "lucide-react";
import { LanguagePicker } from "./language-picker";
import { ButtonLink } from "./ui/button";
import { GlowIcon, Section, SectionHeader } from "./ui/layout";

export function Integrate() {
  return (
    <Section id="integrate">
      <SectionHeader centered icon={<GlowIcon icon={Plug} />} title="Plugged in tonight, in any language">
        Node.js and Python have an SDK. Every other language sends one HTTP request.
      </SectionHeader>
      <div className="mx-auto max-w-[64rem]">
        <LanguagePicker />
        <div className="mt-8 flex justify-center">
          <ButtonLink href={LINKS.integration}>
            Open the integration guide <ArrowRight />
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}
