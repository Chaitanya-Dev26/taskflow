import { Launch } from "@/components/launch/launch";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Launch",
  description: "Accounts open with the launch. Until then, you can try the dashboard with sample data.",
};

export default function LaunchPage() {
  return <Launch />;
}
