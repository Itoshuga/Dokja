import { Suspense } from "react";

import { ExplorePage } from "@/components/explore-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function Page() {
  return (
    <Suspense
      fallback={<Skeleton className="mx-auto h-96 max-w-3xl rounded-[2rem]" />}
    >
      <ExplorePage />
    </Suspense>
  );
}
