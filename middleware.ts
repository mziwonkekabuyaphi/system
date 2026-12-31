// middleware.ts
//
// Entry point Next.js runs. Two jobs, in this order:
//   0. A request on the free sites domain (glow-salon.zozoweb.co.za) is routed to that shop's pages (lib/domains/sites-domain).
//   1. A request on a shop's OWN domain (book.theirsalon.co.za) is routed to that shop's public
//      pages (lib/domains), or refused. It never reaches the session code.
//   2. Everything on our own hostnames goes through updateSession, as before.
//
// Before this change the hostname routing lived in an unused `middleware` export inside
// lib/supabase/middleware.ts. Next.js only runs this root file, so it never executed.

import { NextResponse, type NextRequest } from "next/server"

import { handleCustomDomain } from "@/lib/domains/handle-custom-domain"
import { handleSitesDomain } from "@/lib/domains/handle-sites-domain"
import { isSitesHostname } from "@/lib/domains/sites-domain"
import { isPlatformHostname, normalizeHost } from "@/lib/domains/custom-domain-routing"
import { frameAncestors } from "@/lib/widget-frame"
import { updateSession } from "@/lib/supabase/middleware"

export async function middleware(request: NextRequest) {
  // The booking widget: only the shop's listed websites may frame it. next.config.ts leaves X-Frame-Options off here.
  if (request.nextUrl.pathname.startsWith("/embed/")) {
    const response = NextResponse.next()
    response.headers.set("Content-Security-Policy", await frameAncestors(request.nextUrl.pathname.split("/")[2] ?? ""))
    return response
  }

  const host = normalizeHost(request.headers.get("host") ?? request.nextUrl.host)

  // Free subdomains ({slug}.<sites domain>) first: the sites domain may sit under a platform-looking name.
  if (host && isSitesHostname(host)) return await handleSitesDomain(request, host)

  if (!host || isPlatformHostname(host)) {
    const response = await updateSession(request)
    // A shop's site on OUR address is a duplicate of its own address; keep search engines on the real one.
    if (request.nextUrl.pathname.startsWith("/site/")) response.headers.set("X-Robots-Tag", "noindex")
    return response
  }
  return await handleCustomDomain(request, host)
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
