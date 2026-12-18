"use client";

import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, type Meta, type Place, type User } from "./api";

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    // /auth/session answers 200 with null when signed out (no 401 in every visitor's console).
    queryFn: () => api<User | null>("/auth/session"),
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

/** Whether a CSS media query matches; false during server rendering. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
