"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { InstallPromptProvider } from "@/components/install-prompt-provider";
import { ServiceWorkerRegistrar } from "@/components/service-worker-registrar";

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <InstallPromptProvider>
      <QueryClientProvider client={queryClient}>
        <ServiceWorkerRegistrar />
        {children}
      </QueryClientProvider>
    </InstallPromptProvider>
  );
}
