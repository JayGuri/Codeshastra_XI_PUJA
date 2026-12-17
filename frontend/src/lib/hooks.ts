"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError, type Meta, type Place, type User } from "./api";

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api<User>("/auth/me").catch((e) => {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }),
    staleTime: 60_000,
  });
}

/** Locates a typed place name for the planner's globe preview. Each name is looked up once; misses aren't retried. */
export function usePlace(name: string) {
  const q = name.trim();
  return useQuery({
    queryKey: ["place", q.toLowerCase()],
    queryFn: () => api<Place>(`/places?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
    staleTime: Infinity,
    retry: false,
  });
}

export function useMeta() {
  return useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("/meta"), staleTime: 5 * 60_000 });
}
