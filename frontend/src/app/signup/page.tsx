import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Create an account", robots: { index: false, follow: true } };

export default function SignUp() {
  return (
    <Suspense>
      <AuthPage mode="signup" />
    </Suspense>
  );
}
