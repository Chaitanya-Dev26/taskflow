import { Crosses, Frame, PageTop } from "@/components/ui/layout";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy", description: "This website sets no cookies and follows nobody." };

const POINTS = [
  { title: "No cookies", text: "This website sets none, so there is nothing to accept or refuse." },
  { title: "No tracking", text: "We don’t count visits, and no other company gets to see what you do here." },
  { title: "The demos stay with you", text: "Everything you click in the demos happens in your browser, with made-up jobs. None of it is sent to us." },
  { title: "When you write to us", text: "We use your name, your email address and your message to answer you, and for nothing else." },
  { title: "Our web host", text: "The company that delivers this website sees your IP address, as with every website you open." },
];

export default function PrivacyPage() {
  return (
    <>
      <PageTop title="Privacy." text="This website follows nobody." />
      <section aria-label="Details" className="border-t">
        <Frame>
          <Crosses />
          <dl>
            {POINTS.map(({ title, text }) => (
              <div key={title} className="grid gap-x-10 gap-y-2 border-b px-5 py-8 last:border-b-0 sm:px-10 md:grid-cols-[20rem_1fr]">
                <dt className="text-[17px] font-medium tracking-[-0.015em]">{title}</dt>
                <dd className="max-w-[40rem] text-[17px] leading-relaxed tracking-[-0.01em] text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </Frame>
      </section>
    </>
  );
}
