"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useMe } from "@/lib/hooks";
import type { User } from "@/lib/api";
import { ErrorState, LoadingBlock } from "./ui";

/** Renders children only for a signed-in user; otherwise sends them to sign in and back. */
export function RequireAuth({ children }: { children: (user: User) => ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (me.data === null) router.replace(`/signin?next=${encodeURIComponent(path)}`);
  }, [me.data, path, router]);

  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} title="We couldn't check your session" />;
  if (!me.data) return <LoadingBlock label={me.data === null ? "Redirecting to sign in" : "Loading"} />;
  return children(me.data);
}
