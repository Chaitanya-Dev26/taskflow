import { Closing } from "@/components/closing";
import { Comparison } from "@/components/pricing/comparison";
import { PlanPicker } from "@/components/pricing/plan-picker";
import { PageTop } from "@/components/ui/layout";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Start free with 50,000 jobs a month. Pay when you grow.",
};

export default function PricingPage() {
  return (
    <>
      <PageTop title="Start free." text="Pay when you grow." />
      <PlanPicker />
      <Comparison />
      <Closing />
    </>
  );
}
