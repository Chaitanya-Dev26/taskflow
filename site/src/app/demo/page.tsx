import { Dashboard } from "@/components/dashboard/dashboard";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Demo" };

export default function DemoPage() {
  return (
    <main>
      <h1 className="sr-only">TaskFlow demo</h1>
      <Dashboard fullScreen />
    </main>
  );
}
