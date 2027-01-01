import { Dashboard } from "@/components/dashboard/dashboard";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <main>
      <h1 className="sr-only">TaskFlow dashboard</h1>
      <Dashboard fullScreen />
    </main>
  );
}
