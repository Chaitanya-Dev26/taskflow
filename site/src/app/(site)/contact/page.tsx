import { ContactForm } from "@/components/contact/contact-form";
import { Crosses, Frame, PageTop } from "@/components/ui/layout";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Talk to sales",
  description: "Tell us what runs behind your product, and we’ll show you how it runs on TaskFlow.",
};

const TOPICS = [
  { name: "Your cloud", text: "Run TaskFlow in your own AWS, Google Cloud or Azure account." },
  { name: "Your rules", text: "Single sign-on, roles, an audit log and your own keys." },
  { name: "Your move", text: "Bring the queue you have today, one job at a time." },
];

export default function ContactPage() {
  return (
    <>
      <PageTop title="Talk to sales." text="Tell us what runs behind your product." />
      <section aria-label="Contact" className="border-t">
        <Frame>
          <Crosses />
          <div className="grid lg:grid-cols-[1fr_27rem]">
            <ContactForm />
            <ul className="grid border-t lg:border-t-0 lg:border-l">
              {TOPICS.map(({ name, text }) => (
                <li key={name} className="border-b px-5 py-9 text-[17px] leading-[1.45] tracking-[-0.015em] last:border-b-0 sm:px-10 lg:py-11">
                  <h2 className="font-medium">{name}</h2>
                  <p className="mt-1 text-subtle">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </Frame>
      </section>
    </>
  );
}
