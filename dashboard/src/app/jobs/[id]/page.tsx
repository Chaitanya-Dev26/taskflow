import { JobDetailView } from "@/components/jobs/job-detail";
import { Skeleton } from "@/components/ui/misc";
import { Suspense } from "react";

export const metadata = { title: "Job" };

// With Cache Components, dynamic params are runtime data and must be read inside Suspense.
export default function Page({ params }: PageProps<"/jobs/[id]">) {
  return (
    <Suspense fallback={<div className="p-8"><Skeleton className="h-64 rounded-xl" /></div>}>
      {params.then(({ id }) => (
        <JobDetailView id={id} />
      ))}
    </Suspense>
  );
}
