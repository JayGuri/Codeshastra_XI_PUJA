import { ButtonLink, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <title>Page not found · PUJA Travels</title>
      <EmptyState
        title="This page isn't on the map"
        action={
          <div className="flex flex-wrap gap-2 sm:justify-center">
            <ButtonLink href="/">Go home</ButtonLink>
            <ButtonLink href="/trips" variant="secondary">
              My trips
            </ButtonLink>
          </div>
        }
      >
        The address may be mistyped, or the page has moved.
      </EmptyState>
    </div>
  );
}
