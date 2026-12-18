"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { ToastProvider } from "./Toast";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const qc: QueryClient = new QueryClient({
      queryCache: new QueryCache({
        // A 401 anywhere means the session ended: mark the user signed out so pages redirect.
        onError: (e, query) => {
          if (e instanceof ApiError && e.status === 401 && query.queryKey[0] !== "me") qc.setQueryData(["me"], null);
        },
      }),
      defaultOptions: {
        queries: {
          retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
          refetchOnWindowFocus: false,
        },
      },
    });
    return qc;
  });
  // The free API host sleeps when idle; start waking it the moment any page opens, not on first use.
  useEffect(() => {
    fetch("/api/health", { cache: "no-store" }).catch(() => {});
  }, []);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
