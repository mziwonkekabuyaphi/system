"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import styles from "./AuthForm.module.css";
import { LEGAL } from "@/lib/legal/company";
import { PasswordInput } from "./PasswordInput";

export function SignupForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkInbox, setCheckInbox] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }

    if (!accepted) {
      setError("Please accept the Terms of Service and Privacy Policy.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    // raw_user_meta_data.full_name is picked up by the handle_new_auth_user
    // trigger, which creates the matching public.profiles row automatically.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // legal_version records which wording was ticked; the database stamps the time (see legal_acceptances).
        data: { full_name: fullName, legal_version: LEGAL.VERSION },
        // next=/onboarding tells /auth/callback where to send a user after
        // they click the confirmation link, so they land on "create or
        // join a business" instead of the default /app destination.
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
      },
    });

    setLoading(false);

    if (error) {
      setError(error.message);
      return;
    }

    if (data.session) {
      // Email confirmation is off — the user is already signed in.
      // Send them to onboarding, not /admin, since they have no
      // business/tenant yet.
      router.push("/onboarding");
      router.refresh();
      return;
    }

    setCheckInbox(true);
  }

  if (checkInbox) {
    return (
      <p className={styles.success}>
        Almost there — we sent a confirmation link to <strong>{email}</strong>.
        Follow it to activate your account.
      </p>
    );
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.field}>
        <label htmlFor="fullName">Full name</label>
        <input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="email">Work email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="password">Password</label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          invalid={!!error}
        />
      </div>

      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, lineHeight: 1.5 }}>
        <input
          type="checkbox"
          required
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          style={{ marginTop: 3 }}
        />
        <span>
          I agree to the{" "}
          <a href="/terms" target="_blank" rel="noopener" style={{ textDecoration: "underline" }}>Terms of Service</a>{" "}
          and have read the{" "}
          <a href="/privacy" target="_blank" rel="noopener" style={{ textDecoration: "underline" }}>Privacy Policy</a>.
        </span>
      </label>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button className={styles.submit} type="submit" disabled={loading}>
        {loading ? "Creating account…" : "Create account"}
      </button>

      <p className={styles.footerLine}>
        Already have an account? <a href="/login">Sign in</a>
      </p>
    </form>
  );
}
