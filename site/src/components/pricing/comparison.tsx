import { cn } from "@/lib/utils";
import { Check, Minus } from "lucide-react";
import { Section } from "../ui/layout";
import { COMPARISON, PLANS } from "./plans";

/** On a phone the names stay in place while the plans scroll sideways. */
const pinned = "sticky left-0 bg-background";

export function Comparison() {
  return (
    <Section id="compare" title="You pay for jobs, not for tries." text="Retries and replays are free in every plan.">
      <div role="region" aria-label="Compare the plans" tabIndex={0} className="overflow-x-auto border-t outline-offset-[-2px]">
        <table className="w-full min-w-[41rem] table-fixed text-left text-sm">
          <thead>
            <tr className="h-16 border-b">
              <th className={cn(pinned, "w-[10.5rem] sm:w-[30%]")}>
                <span className="sr-only">Feature</span>
              </th>
              {PLANS.map((plan) => (
                <th key={plan} scope="col" className="font-medium">
                  {plan}
                </th>
              ))}
            </tr>
          </thead>
          {COMPARISON.map(({ title, rows }) => (
            <tbody key={title}>
              <tr className="h-14 border-b bg-card">
                <th scope="colgroup" colSpan={5} className="text-[13px] font-normal text-subtle">
                  <span className="sticky left-0 pl-5 sm:pl-10">{title}</span>
                </th>
              </tr>
              {rows.map(({ name, values }) => (
                <tr key={name} className="h-14 border-b [tbody:last-child>&:last-child]:border-b-0">
                  <th scope="row" className={cn(pinned, "pr-4 pl-5 font-normal sm:pl-10")}>
                    {name}
                  </th>
                  {values.map((value, i) => (
                    <td key={i} className="pr-4 text-muted-foreground">
                      <Value value={value} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Section>
  );
}

const Value = ({ value }: { value: string | boolean }) => {
  if (typeof value === "string") return value;
  const Icon = value ? Check : Minus;
  return <Icon className={value ? "size-4 text-foreground" : "size-4 text-[#5c5c5c]"} role="img" aria-label={value ? "Included" : "Not included"} />;
};
