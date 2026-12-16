"use client";

import { useEffect } from "react";
import { Alert, Button, ButtonLink } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <Alert
        title="Something went wrong on this page"
        action={
          <div className="flex gap-2">
            <Button size="sm" onClick={reset}>
              Try again
            </Button>
            <ButtonLink size="sm" variant="secondary" href="/">
              Go home
            </ButtonLink>
          </div>
        }
      >
        The page hit an unexpected error. Trying again usually fixes it.
      </Alert>
    </div>
  );
}
