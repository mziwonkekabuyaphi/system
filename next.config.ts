import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // The old booking-and-queue site lived at "/" and "/demo/*". It now lives at "/queue/*", and "/" is the ZozoApp
      // platform site. Old links and bookmarks keep working.
      { source: "/queue/products/whatsapp-sms", destination: "/queue/products/whatsapp-ai", permanent: true },
      { source: "/queue/live", destination: "/queue/industries", permanent: true },
      { source: "/demo", destination: "/queue", permanent: true },
      { source: "/demo/:path*", destination: "/queue/:path*", permanent: true },
      // Lounge is now part of Shisha.
      { source: "/lounge", destination: "/shisha/pricing", permanent: false },
      { source: "/lounge/:path(pricing|guide|how-it-works)", destination: "/shisha/pricing", permanent: false },
      { source: "/platform/lounge", destination: "/platform/shisha", permanent: false },
    ]
  },

  // Basic browser protections on every page. Deliberately NOT included: a full Content-Security-Policy and a
  // Permissions-Policy (they can block the Meta sign-in popup and the camera used by the gate scanner).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Other websites can't put your admin or kiosk pages inside a frame (clickjacking). Your own pages can.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // The browser must trust the Content-Type we send instead of guessing.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Links to other sites get the shop's domain only, never the full page address.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ]
  },

  typescript: {
    // TODO: remove once type errors are fixed
    ignoreBuildErrors: true,
  },

  // Photo uploads (event banners, ZozoWeb site photos) are allowed up to 3 MB, but Server Actions
  // refuse request bodies over 1 MB unless told otherwise.
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },

  // @resvg/resvg-js is a native Node addon (.node binary). Turbopack can't
  // bundle those, so keep it external: Node loads it at runtime and Vercel
  // ships the right platform binary with the function.
  serverExternalPackages: ["@resvg/resvg-js"],

  // The ticket renderer reads its fonts from disk at runtime, which Next's
  // file tracing can't see on its own. Without this the fonts are missing on
  // Vercel and the ticket silently falls back to the text-only confirmation.
  outputFileTracingIncludes: {
    "/api/**": ["./lib/whatsapp/fonts/**/*"],
    "/kiosk/**": ["./lib/whatsapp/fonts/**/*"],
  },
}

export default nextConfig
