import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata = { title: "Create account · ZozoApp" };

export default function SignupPage() {
  return (
    <AuthShell
      tagline="Set up your sign-in once and use it across ZozoApp."
      heading="Create your account"
      subheading="Start with your own sign-in — you can create or join a business next."
    >
      <Suspense fallback={null}>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
