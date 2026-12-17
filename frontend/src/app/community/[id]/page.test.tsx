import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ListingPage from "./page";

const mocks = vi.hoisted(() => ({ id: "", api: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: mocks.id }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: mocks.api,
}));

describe("community listing route id", () => {
  beforeEach(() => {
    mocks.api.mockReset();
  });

  it.each(["..", "../trips/0123456789abcdef0123456789abcdef", "%2e%2e", "%2F", "..%2Ftrips"])(
    "does not request the API for invalid id %s",
    (id) => {
      mocks.id = id;
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      render(
        <QueryClientProvider client={client}>
          <ListingPage />
        </QueryClientProvider>,
      );

      expect(screen.getByText("Invalid group trip link")).toBeInTheDocument();
      expect(mocks.api).not.toHaveBeenCalled();
    },
  );
});
