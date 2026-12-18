import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };

export default function SignIn() {
  return (
    <Suspense>
      <AuthPage mode="signin" />
    </Suspense>
  );
}
