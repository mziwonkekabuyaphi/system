// app/admin/settings/GrowthSectionsEditor.tsx
"use client"

import { useState } from "react"

import { consentText } from "@/lib/site/signup"
import { cleanVideoUrl } from "@/lib/site/video"
import { CUSTOM_BADGE_MAX, DEFAULT_TRUST_ICON, MAX_CUSTOM_BADGES, POPUP_DELAY, TRUST_BADGES, TRUST_GROUPS, TRUST_ICONS, cleanGoogleUrl, type SiteContent, type SiteTrustCustom, type TrustId } from "@/lib/site/types"
import { Block, Field, Rows } from "./editor-bits"
import { ScheduleFields } from "./ScheduleFields"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Win more customers": trust badges, video, Google reviews, gift voucher / loyalty card, price-list
// download, WhatsApp chat bubble and the welcome pop-up. Every one is a switch that opens its own small editor, works on
// every template, and stays hidden until it has something to show. Everything typed is cleaned again on the server
// (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const warn = (text: string) => <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>

/** A number box that lets you type "4." on the way to "4.8" (a plain controlled number input fights you). */
function NumberField({ value, onChange, min, max, placeholder, label }: { value: number; onChange: (n: number) => void; min: number; max: number; placeholder?: string; label: string }) {
  const [raw, setRaw] = useState(value ? String(value) : "")
  return (
    <input
      aria-label={label}
      className={inputClass}
      inputMode="decimal"
      placeholder={placeholder}
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value)
        const n = Number(e.target.value.replace(",", "."))
        onChange(Number.isFinite(n) && n >= min && n <= max ? n : 0)
      }}
    />
  )
}

export function GrowthCard({ c, set }: { c: SiteContent; set: Setter }) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const noWa = !c.whatsappNumber
  const waWarn = noWa && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Add your WhatsApp number under “Opening hours and address” above, or the WhatsApp button stays hidden.</p>

  const toggleBadge = (id: TrustId, on: boolean) => {
    const next = on ? [...c.trust.filter((x) => x !== id), id] : c.trust.filter((x) => x !== id)
    set("trust", next)
  }
  const videoBad = c.video.url.trim() !== "" && cleanVideoUrl(c.video.url) === ""
  const googleBad = c.googleReviews.url.trim() !== "" && cleanGoogleUrl(c.googleReviews.url) === ""
  const downloadBad = c.download.url.trim() !== "" && !c.download.url.trim().toLowerCase().startsWith("https://")
  const perk = c.perk
  const popup = c.popup

  return (
    <SettingsCard title="Win more customers" description="Extras you can switch on for your page. Each one stays hidden until you’ve filled it in.">
      <Block title="Trust badges" hint="Small “good to know” badges such as Halaal or Free Wi-Fi. Only tick what is true for your business." on={c.show.trust} onChange={(v) => flip("trust", v)}>
        {TRUST_GROUPS.map((g) => (
          <fieldset key={g.id} className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{g.label}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {TRUST_BADGES.filter((b) => b.group === g.id).map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" className="h-5 w-5" checked={c.trust.includes(b.id)} onChange={(e) => toggleBadge(b.id, e.target.checked)} />
                  {b.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-sm font-medium text-ink">Your own badges</p>
          <p className="text-xs text-ink-muted">Not on the list? Write your own, such as “Est. 2009” or “Free chai on Fridays”. Up to {MAX_CUSTOM_BADGES}, shown after the ticked ones.</p>
          <Rows<SiteTrustCustom>
            items={c.trustCustom}
            max={MAX_CUSTOM_BADGES}
            blank={{ label: "", icon: DEFAULT_TRUST_ICON }}
            addLabel="Add your own badge"
            onChange={(next) => set("trustCustom", next)}
            render={(b, update) => (
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <Field label="Badge wording">
                  <input className={inputClass} maxLength={CUSTOM_BADGE_MAX} placeholder="e.g. Est. 2009" value={b.label} onChange={(e) => update({ ...b, label: e.target.value })} />
                </Field>
                <Field label="Symbol">
                  <select className={inputClass} value={b.icon} onChange={(e) => update({ ...b, icon: e.target.value as SiteTrustCustom["icon"] })}>
                    {TRUST_ICONS.map((i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </Field>
              </div>
            )}
          />
        </div>
      </Block>

      <Block title="Video" hint="One YouTube or Vimeo video on your page, for a tour, a promo or a how-to." on={c.show.video} onChange={(v) => flip("video", v)}>
        <Field label="YouTube or Vimeo link">
          <input className={inputClass} maxLength={300} placeholder="https://www.youtube.com/watch?v=…" value={c.video.url} onChange={(e) => set("video", { ...c.video, url: e.target.value })} />
        </Field>
        {videoBad && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">That doesn’t look like a YouTube or Vimeo link, so the video stays hidden. Copy the link from the video’s Share button.</p>}
        <Field label="What is the video? (for people who can’t see it)">
          <input className={inputClass} maxLength={80} placeholder="e.g. A tour of our lounge" value={c.video.title} onChange={(e) => set("video", { ...c.video, title: e.target.value })} />
        </Field>
      </Block>

      <Block title="Google reviews" hint="A “Leave a Google review” button and, if you like, your Google rating." on={c.show.googleReviews} onChange={(v) => flip("googleReviews", v)}>
        <Field label="Your Google review link">
          <input className={inputClass} maxLength={500} placeholder="https://g.page/r/…" value={c.googleReviews.url} onChange={(e) => set("googleReviews", { ...c.googleReviews, url: e.target.value })} />
        </Field>
        <p className="text-xs text-ink-muted">In Google Business Profile choose “Ask for reviews” and copy the link. Only Google links work here.</p>
        {googleBad && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">That isn’t a Google link, so the button stays hidden.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Your rating on Google (optional)">
            <NumberField label="Rating" value={c.googleReviews.rating} min={1} max={5} placeholder="e.g. 4.8" onChange={(n) => set("googleReviews", { ...c.googleReviews, rating: n })} />
          </Field>
          <Field label="Number of Google reviews (optional)">
            <NumberField label="Review count" value={c.googleReviews.count} min={1} max={1_000_000} placeholder="e.g. 212" onChange={(n) => set("googleReviews", { ...c.googleReviews, count: Math.floor(n) })} />
          </Field>
        </div>
        <p className="text-xs text-ink-muted">Type only the rating and count Google shows for your business right now. We don’t check or update them, so keep them honest.</p>
      </Block>

      <Block title="Gift voucher or loyalty card" hint="A card that tells people about your vouchers or rewards, with a button that opens WhatsApp with a ready message." on={c.show.perk} onChange={(v) => flip("perk", v)}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButtonClass} onClick={() => set("perk", { ...perk, title: "Gift vouchers", text: "Give someone a treat. Pick an amount and we’ll send you a voucher on WhatsApp.", buttonLabel: "Buy a voucher", message: "Hi, I’d like to buy a gift voucher." })}>Fill in a gift voucher</button>
          <button type="button" className={secondaryButtonClass} onClick={() => set("perk", { ...perk, title: "Loyalty rewards", text: "Come back often and earn a reward. Ask us how it works.", buttonLabel: "Ask about rewards", message: "Hi, how does your loyalty reward work?" })}>Fill in a loyalty card</button>
        </div>
        <Field label="Title"><input className={inputClass} maxLength={60} placeholder="Gift vouchers" value={perk.title} onChange={(e) => set("perk", { ...perk, title: e.target.value })} /></Field>
        <Field label="Text"><textarea className={inputClass} rows={3} maxLength={300} placeholder="What it is and how it works" value={perk.text} onChange={(e) => set("perk", { ...perk, text: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Button wording"><input className={inputClass} maxLength={28} placeholder="Buy a voucher" value={perk.buttonLabel} onChange={(e) => set("perk", { ...perk, buttonLabel: e.target.value })} /></Field>
          <Field label="Message we send you on WhatsApp"><input className={inputClass} maxLength={200} placeholder="Hi, I’d like to buy a gift voucher." value={perk.message} onChange={(e) => set("perk", { ...perk, message: e.target.value })} /></Field>
        </div>
        {waWarn}
        <ScheduleFields what="card" value={perk.schedule} onChange={(schedule) => set("perk", { ...perk, schedule })} />
      </Block>

      <Block title="Menu or price list download" hint="A button that opens your menu or price list (a PDF, for example)." on={c.show.download} onChange={(v) => flip("download", v)}>
        <Field label="Button wording"><input className={inputClass} maxLength={28} placeholder="Download our menu" value={c.download.label} onChange={(e) => set("download", { ...c.download, label: e.target.value })} /></Field>
        <Field label="Link to the file">
          <input className={inputClass} maxLength={500} placeholder="https://…" value={c.download.url} onChange={(e) => set("download", { ...c.download, url: e.target.value })} />
        </Field>
        <p className="text-xs text-ink-muted">Upload the file to Google Drive, Dropbox or your own website, set it so anyone with the link can view it, and paste the link here.</p>
        {downloadBad && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The link has to start with https:// or the button stays hidden.</p>}
      </Block>

      <Block title="WhatsApp chat bubble" hint="A floating button in the corner that opens WhatsApp. On phones your page already has a WhatsApp bar at the bottom, so the bubble shows on tablets and computers." on={c.show.whatsappBubble} onChange={(v) => flip("whatsappBubble", v)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Wording on the bubble"><input className={inputClass} maxLength={30} placeholder="Chat with us" value={c.bubble.greeting} onChange={(e) => set("bubble", { ...c.bubble, greeting: e.target.value })} /></Field>
          <Field label="Which corner">
            <select className={inputClass} value={c.bubble.side} onChange={(e) => set("bubble", { ...c.bubble, side: e.target.value === "left" ? "left" : "right" })}>
              <option value="right">Bottom right</option>
              <option value="left">Bottom left</option>
            </select>
          </Field>
        </div>
        <Field label="Message we send you on WhatsApp (optional)"><input className={inputClass} maxLength={200} placeholder="Leave empty to use your usual WhatsApp message" value={c.bubble.message} onChange={(e) => set("bubble", { ...c.bubble, message: e.target.value })} /></Field>
        {waWarn}
      </Block>

      <Block
        title="Newsletter sign-up (WhatsApp list)"
        hint="A short form where visitors give their WhatsApp number and agree to hear from you. You see and download the list under “Sign-ups” further down this page."
        on={c.show.newsletter}
        onChange={(v) => flip("newsletter", v)}
      >
        <Field label="Intro (optional)"><input className={inputClass} maxLength={200} placeholder="Get news and offers from us on WhatsApp." value={c.signup.intro} onChange={(e) => set("signup", { ...c.signup, intro: e.target.value })} /></Field>
        <Field label="Button wording (optional)"><input className={inputClass} maxLength={28} placeholder="Join the list" value={c.signup.buttonLabel} onChange={(e) => set("signup", { ...c.signup, buttonLabel: e.target.value })} /></Field>
        <div className="grid gap-2 rounded-lg bg-white p-3 text-xs text-ink">
          <p className="font-semibold">What visitors agree to (this wording can’t be edited, and is saved with each sign-up)</p>
          <p className="text-ink-muted">“{consentText("your business name")}”</p>
          <p className="font-semibold">What we keep</p>
          <p className="text-ink-muted">Their WhatsApp number, their first name if they give it, and that they ticked the box, with the date. Nothing else: no address, no device details.</p>
        </div>
        {warn("Your responsibilities: only message people about what they signed up for. Put a way to opt out (“Reply STOP”) in every message and mark anyone who does as opted out. Delete anyone who tells you the number wasn’t theirs. We can’t check that a number belongs to the person who typed it, so start your first message by saying why you’re writing.")}
        <p className="text-xs text-ink-muted">The list can’t be messaged from inside this app yet: download it and use your own WhatsApp Business tools.</p>
      </Block>

      <Block title="Welcome pop-up offer" hint="A small offer that opens a few seconds after someone arrives. Each visitor sees it once a week. Your own preview shows it every time." on={c.show.popup} onChange={(v) => flip("popup", v)}>
        <Field label="Title"><input className={inputClass} maxLength={60} placeholder="10% off your first visit" value={popup.title} onChange={(e) => set("popup", { ...popup, title: e.target.value })} /></Field>
        <Field label="Text"><textarea className={inputClass} rows={2} maxLength={240} placeholder="Message us on WhatsApp to claim it." value={popup.text} onChange={(e) => set("popup", { ...popup, text: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Promo code (optional)"><input className={inputClass} maxLength={20} placeholder="WELCOME10" value={popup.code} onChange={(e) => set("popup", { ...popup, code: e.target.value })} /></Field>
          <Field label="Button wording"><input className={inputClass} maxLength={28} placeholder="Claim on WhatsApp" value={popup.buttonLabel} onChange={(e) => set("popup", { ...popup, buttonLabel: e.target.value })} /></Field>
        </div>
        <Field label="Message we send you on WhatsApp (optional)"><input className={inputClass} maxLength={200} placeholder="Hi, I’d like the welcome offer." value={popup.message} onChange={(e) => set("popup", { ...popup, message: e.target.value })} /></Field>
        <Field label={`Open after how many seconds (${POPUP_DELAY.min} to ${POPUP_DELAY.max})`}>
          <NumberField label="Seconds" value={popup.delaySeconds} min={POPUP_DELAY.min} max={POPUP_DELAY.max} placeholder={String(POPUP_DELAY.fallback)} onChange={(n) => set("popup", { ...popup, delaySeconds: Math.round(n) || POPUP_DELAY.fallback })} />
        </Field>
        {noWa && <p className="text-xs text-ink-muted">Without a WhatsApp number the pop-up just shows your offer and a “Got it” button.</p>}
        <ScheduleFields what="pop-up" value={popup.schedule} onChange={(schedule) => set("popup", { ...popup, schedule })} />
      </Block>
    </SettingsCard>
  )
}
