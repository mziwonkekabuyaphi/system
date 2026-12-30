// lib/sms/text.ts
// SMS length rules. Safe to import in browser code.

const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
const GSM_DOUBLE = "^{}\\[~]|€\f"

/** Curly quotes and long dashes would cut the limit from 160 to 70, so swap them for plain ones. */
export function plainSmsText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .trim()
}

/** How many SMS the network will charge for this text. */
export function smsSegments(text: string): number {
  if (!text) return 0
  let units = 0
  let unicode = false
  for (const ch of text) {
    if (GSM_BASIC.includes(ch)) units += 1
    else if (GSM_DOUBLE.includes(ch)) units += 2
    else {
      unicode = true
      break
    }
  }
  if (unicode) return text.length <= 70 ? 1 : Math.ceil(text.length / 67)
  return units <= 160 ? 1 : Math.ceil(units / 153)
}
