import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = { title: "Sign in · ZozoApp" };

export default function LoginPage() {
  return (
    <AuthShell
      tagline="One sign-in for everything on ZozoApp."
      heading="Sign in"
      subheading="Welcome back. Enter your details to continue."
    >
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
