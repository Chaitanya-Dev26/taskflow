import { Section, SectionHeader } from "../ui/layout";
import { DeadLetterCard } from "./dead-letter";
import { DuplicatesCard } from "./duplicates";
import { PrioritiesCard } from "./priorities";
import { RetriesCard } from "./retries";
import { SchedulesCard } from "./schedules";
import { SignedCard } from "./signed";

export function Features() {
  return (
    <Section id="features">
      <SectionHeader title="The hard parts, already built">
        Every card here works, with the same rules as the real thing. Change something and watch what TaskFlow does.
      </SectionHeader>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-12">
        <RetriesCard className="lg:col-span-7" />
        <PrioritiesCard className="lg:col-span-5" />
        <SchedulesCard className="lg:col-span-5" />
        <DeadLetterCard className="lg:col-span-7" />
        <DuplicatesCard className="lg:col-span-6" />
        <SignedCard className="lg:col-span-6" />
      </div>
    </Section>
  );
}
