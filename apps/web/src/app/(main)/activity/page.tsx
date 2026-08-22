import type { Metadata } from "next";
import { Suspense } from "react";

import { ActivityPage } from "@/components/activity-page";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Activité",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={<ActivityRouteLoading />}>
      <ActivityPage />
    </Suspense>
  );
}

function ActivityRouteLoading() {
  return (
    <div
      aria-label="Page Activité en cours de chargement"
      className="mx-auto max-w-4xl"
      role="status"
    >
      <Skeleton className="h-3 w-20" />
      <Skeleton className="mt-4 h-10 w-36" />
      <Skeleton className="mt-3 h-4 w-80 max-w-full" />
      <Skeleton className="mt-7 h-12 w-full rounded-xl" />
      <div className="mt-5 flex gap-2">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton className="h-9 w-20 rounded-full" key={item} />
        ))}
      </div>
    </div>
  );
}
