import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Where to send the user after sign-in. Only a path on THIS site is allowed. Before, `next` was glued
 * straight onto the origin, so a crafted link such as ?next=.evil.com or ?next=@evil.com could send a
 * freshly signed-in user to another website. Anything that isn't a plain same-site path becomes /app.
 */
function safeNext(raw: string | null, origin: string): string {
  const fallback = "/app";
  if (!raw || raw.length > 500) return fallback;
  // Must start with exactly one "/" and contain no backslash or control characters.
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f]/.test(raw)) return fallback;
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"), origin);
  const errorCode = searchParams.get("error_code");
  const errorDescription = searchParams.get("error_description");

  // Supabase redirects here with error params when a link is expired,
  // already used, or otherwise invalid — before any code exchange happens.
  if (errorCode) {
    const message =
      errorCode === "otp_expired"
        ? "That confirmation link has expired. Sign up again or request a new one."
        : (errorDescription?.replace(/\+/g, " ") ?? "That link is no longer valid.");

    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(message)}`
    );
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }

    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`
    );
  }

  return NextResponse.redirect(
    `${origin}/login?error=${encodeURIComponent("Missing confirmation code.")}`
  );
}
