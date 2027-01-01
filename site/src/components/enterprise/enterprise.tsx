import { Cloud, Globe, Headset, KeyRound, LogIn, Network, type LucideIcon } from "lucide-react";
import { ButtonLink } from "../ui/button";
import { Section } from "../ui/layout";
import { Access } from "./access";

const PROMISES: { icon: LucideIcon; name: string; text: string }[] = [
  { icon: LogIn, name: "Single sign-on", text: "Your team signs in with Okta, Entra or Google." },
  { icon: Cloud, name: "Your own cloud", text: "Runs in your AWS, Google Cloud or Azure account." },
  { icon: KeyRound, name: "Your own keys", text: "Payloads are locked with keys that only you hold." },
  { icon: Globe, name: "Regions", text: "Your data stays in the country you choose." },
  { icon: Network, name: "Private network", text: "Workers and databases never face the internet." },
  { icon: Headset, name: "Support, day and night", text: "An engineer answers, on weekends too." },
];

export function Enterprise() {
  return (
    <Section id="enterprise" title="Ready for your security team." text="What they ask for is already built in." action={<ButtonLink href="/contact">Talk to sales</ButtonLink>}>
      <Access />
      <ul className="grid gap-px border-t bg-border sm:grid-cols-2 lg:grid-cols-3">
        {PROMISES.map(({ icon: Icon, name, text }) => (
          <li key={name} className="bg-background px-5 py-8 sm:px-10 sm:py-10">
            <Icon className="size-[22px]" strokeWidth={1.5} aria-hidden />
            <div className="mt-8 max-w-[19rem] text-[17px] leading-[1.4] tracking-[-0.015em] text-pretty">
              <h3 className="inline font-medium">{name}.</h3> <p className="inline text-subtle">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
