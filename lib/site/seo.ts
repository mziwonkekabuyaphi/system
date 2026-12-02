// lib/site/seo.ts
//
// The title and description search engines and social apps show for a landing page. The owner's own words
// (Settings > Website > Search and sharing) win; a blank field falls back to what the page already says.
// One function, used by the live page (generateMetadata) AND by the editor's preview, so they can't disagree.

import { SEO_DESCRIPTION_MAX, type SiteContent } from "./types"

export function resolveSeo(c: SiteContent, shopName: string): { title: string; description: string } {
  const fallbackTitle = c.headline.toLowerCase().includes(shopName.toLowerCase()) ? c.headline : `${shopName}: ${c.headline}`
  return {
    title: c.seo.title || fallbackTitle,
    description: (c.seo.description || c.subheadline || c.about || c.headline).slice(0, SEO_DESCRIPTION_MAX),
  }
}
