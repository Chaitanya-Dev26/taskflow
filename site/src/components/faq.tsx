import { LINKS } from "@/lib/links";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Section, textLink } from "./ui/layout";

const QUESTIONS: { question: string; answer: ReactNode }[] = [
  {
    question: "Is this like Kafka?",
    answer:
      "No. Kafka is a stream of events that many readers can follow and replay. TaskFlow is for work that has to get done: each job goes to one worker, and it's finished when that worker succeeds. Sidekiq, Celery and BullMQ are closer relatives.",
  },
  {
    question: "Which languages can I use?",
    answer:
      "Anything that can make an HTTP request can send jobs, and Node.js and Python have an SDK. To run jobs, write Python functions, or let TaskFlow call an address in your own app, whatever it's written in.",
  },
  {
    question: "Can a job run twice?",
    answer:
      "In rare cases, yes. If a worker dies or freezes halfway through a job, another worker starts that job again. Every job keeps the same id, so your code can recognise a repeat and skip what's already done.",
  },
  {
    question: "Do I need to host it myself?",
    answer:
      "For now, yes. Docker is all you need: it starts the API, the coordinators, the workers, PostgreSQL, Redis and the dashboard. A hosted version is planned, and early access is how you hear about it first.",
  },
  {
    question: "Is it ready for production?",
    answer: (
      <>
        Not out of the box. The first version is complete and thoroughly crash-tested, but it hasn&apos;t run in production yet.
        Before real users depend on it,{" "}
        <a href={LINKS.production} className={textLink}>
          change the default passwords and keep the databases private
        </a>
        . The dashboard has no login yet, so keep it off the public internet.
      </>
    ),
  },
  {
    question: "Were those demos real?",
    answer:
      "They're simulations that run in your browser with sample data, and some waits are shortened so you can follow along. They use the same rules as TaskFlow itself for retries, queues, schedules and signatures.",
  },
];

export function Faq() {
  return (
    <Section id="faq">
      <div className="grid gap-10 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div className="enter self-start lg:sticky lg:top-32">
          <h2 className="title shine text-[2.35rem] text-balance sm:text-6xl">Good questions</h2>
          <p className="mt-4 text-[17px] text-muted-foreground">
            Got another one?{" "}
            <a href={LINKS.issues} className={textLink}>
              Ask it on GitHub
            </a>
          </p>
        </div>
        <div className="enter border-t">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} name="faq" className="group border-b">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 font-display text-xl tracking-[-0.03em] transition-colors hover:text-muted-foreground sm:text-[22px] [&::-webkit-details-marker]:hidden">
                {question}
                <Plus className="size-5 shrink-0 text-subtle transition-transform duration-200 group-open:rotate-45" aria-hidden />
              </summary>
              <p className="max-w-2xl pb-7 text-base leading-relaxed text-pretty text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}
