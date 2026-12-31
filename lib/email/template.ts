// lib/email/template.ts
// One plain, readable layout for every email, with a text-only copy.

export interface EmailContent {
  shop: string
  heading: string
  lines: string[]
  button?: { label: string; url: string }
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export function renderEmail({ shop, heading, lines, button }: EmailContent): { html: string; text: string } {
  // Only web links may become a button.
  const link = button && /^https?:\/\//i.test(button.url) ? button : undefined
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;padding:28px">
<p style="margin:0 0 8px;font-size:13px;color:#78716c">${escape(shop)}</p>
<h1 style="margin:0 0 16px;font-size:20px">${escape(heading)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${escape(l)}</p>`).join("\n")}
${link ? `<p style="margin:20px 0 0"><a href="${escape(link.url)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;font-size:15px">${escape(link.label)}</a></p>` : ""}
</div>
</body></html>`
  const text = [shop, "", heading, "", ...lines, ...(link ? ["", `${link.label}: ${link.url}`] : [])].join("\n")
  return { html, text }
}
