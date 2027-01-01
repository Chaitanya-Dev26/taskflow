import { BreakIt } from "@/components/break-it/break-it";
import { Closing } from "@/components/closing";
import { Customers } from "@/components/customers";
import { Enterprise } from "@/components/enterprise/enterprise";
import { Hero } from "@/components/hero/hero";
import { Integrate } from "@/components/integrate/integrate";
import { Mcp } from "@/components/mcp/mcp";
import { Monitoring } from "@/components/monitoring/monitoring";
import { Platform } from "@/components/platform/platform";
import { Workflows } from "@/components/workflows/workflows";

export default function Page() {
  return (
    <>
      <Hero />
      <Customers />
      <Platform />
      <BreakIt />
      <Workflows />
      <Monitoring />
      <Integrate />
      <Mcp />
      <Enterprise />
      <Closing />
    </>
  );
}
