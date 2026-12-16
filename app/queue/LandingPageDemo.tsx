"use client"

import { useEffect, useRef, useState, type CSSProperties, type ChangeEvent } from "react"
import styles from "./liveExtras.module.css"

type WebsiteSection = "about" | "services" | "gallery" | "hours" | "contact"
type GalleryPhoto = { src: string; alt: string; name: string }
type WebsiteDraft = {
  headline: string
  subheadline: string
  about: string
  accent: string
  address: string
  whatsapp: string
  whatsappMessage: string
  heroImage: string
  gallery: GalleryPhoto[]
  sections: Record<WebsiteSection, boolean>
}
type PreviewMode = "draft" | "published"
type PreviewSize = "phone" | "desktop"

const ACCENTS = [
  { id: "#D9973B", label: "Amber" },
  { id: "#397A62", label: "Olive" },
  { id: "#B96042", label: "Terracotta" },
  { id: "#536B9B", label: "Slate blue" },
]

const SERVICES: Array<[string, string, string]> = [
  ["Classic haircut", "30 min", "R150"],
  ["Beard trim", "20 min", "R80"],
  ["Haircut + beard", "45 min", "R200"],
]

const HOURS: Array<[string, string]> = [
  ["Monday – Friday", "08:00 – 18:00"],
  ["Saturday", "08:00 – 14:00"],
  ["Sunday", "Closed"],
]

const DEFAULT_DRAFT: WebsiteDraft = {
  headline: "A fresh cut, on your time.",
  subheadline: "Book a chair or join the walk-in queue at Mzido’s Barbershop.",
  about: "Good cuts, good conversation, and a warm welcome every time. Come in and make yourself at home.",
  accent: ACCENTS[0].id,
  address: "18 Long Street, Cape Town, South Africa",
  whatsapp: "+27 82 555 0148",
  whatsappMessage: "Hi, I’d like to book a haircut.",
  heroImage: "/zozoweb-barbershop-hero.png",
  gallery: [
    { src: "/zozoweb-barbershop-detail.png", alt: "Neatly arranged barber tools and a leather chair", name: "The barber station" },
    { src: "/zozoweb-barbershop-interior.png", alt: "Bright, welcoming barbershop interior", name: "Inside the shop" },
  ],
  sections: { about: true, services: true, gallery: true, hours: true, contact: true },
}

const SECTION_OPTIONS: Array<{ key: WebsiteSection; label: string }> = [
  { key: "about", label: "About us" },
  { key: "services", label: "Services & prices" },
  { key: "gallery", label: "Photo gallery" },
  { key: "hours", label: "Opening hours" },
  { key: "contact", label: "Visit & contact" },
]

function WebsiteEditor({
  draft,
  update,
  onHeroUpload,
  onGalleryUpload,
  onRemoveGalleryPhoto,
  uploadError,
  published,
  hasUnpublishedChanges,
  onPreview,
  onPublish,
  onUnpublish,
}: {
  draft: WebsiteDraft
  update: (patch: Partial<WebsiteDraft>) => void
  onHeroUpload: (event: ChangeEvent<HTMLInputElement>) => void
  onGalleryUpload: (event: ChangeEvent<HTMLInputElement>) => void
  onRemoveGalleryPhoto: (index: number) => void
  uploadError: string
  published: boolean
  hasUnpublishedChanges: boolean
  onPreview: () => void
  onPublish: () => void
  onUnpublish: () => void
}) {
  const fieldClass = styles.websiteField

  return (
    <section className={styles.websiteEditor} aria-labelledby="website-editor-title">
      <div className={styles.websiteEditorHead}>
        <div>
          <span className={styles.websiteEyebrow}>Settings · Website</span>
          <h3 id="website-editor-title" className={styles.websiteEditorTitle}>Make it feel like your shop</h3>
          <p className={styles.websiteEditorIntro}>Start with the Booking &amp; Queue template, then make the words and photos your own.</p>
        </div>
        <span className={styles.websitePlanBadge}>Business plan</span>
      </div>

      <label className={fieldClass}>
        <span>Headline <small>up to 80 characters</small></span>
        <input maxLength={80} value={draft.headline} onChange={(event) => update({ headline: event.target.value })} />
        <small className={styles.websiteCount}>{draft.headline.length}/80</small>
      </label>
      <label className={fieldClass}>
        <span>Short introduction <small>up to 160 characters</small></span>
        <textarea rows={2} maxLength={160} value={draft.subheadline} onChange={(event) => update({ subheadline: event.target.value })} />
        <small className={styles.websiteCount}>{draft.subheadline.length}/160</small>
      </label>
      <label className={fieldClass}>
        <span>About your shop <small>up to 600 characters</small></span>
        <textarea rows={3} maxLength={600} value={draft.about} onChange={(event) => update({ about: event.target.value })} />
        <small className={styles.websiteCount}>{draft.about.length}/600</small>
      </label>

      <fieldset className={styles.websiteFieldset}>
        <legend>What visitors can see</legend>
        <div className={styles.websiteSectionOptions}>
          {SECTION_OPTIONS.map(({ key, label }) => (
            <label key={key} className={styles.websiteCheck}>
              <input
                type="checkbox"
                checked={draft.sections[key]}
                onChange={(event) => update({ sections: { ...draft.sections, [key]: event.target.checked } })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.websiteFieldset}>
        <legend>Your brand colour</legend>
        <p className={styles.websiteFieldHint}>This is taken from your Branding settings.</p>
        <div className={styles.websiteColors}>
          {ACCENTS.map((color) => (
            <button
              key={color.id}
              type="button"
              className={styles.websiteColor}
              aria-label={`${color.label} brand colour`}
              aria-pressed={draft.accent === color.id}
              onClick={() => update({ accent: color.id })}
            >
              <span style={{ backgroundColor: color.id }} />
              {color.label}
            </button>
          ))}
        </div>
      </fieldset>

      <details className={styles.websiteDetails}>
        <summary>Photos and contact details</summary>
        <label className={fieldClass}>
          <span>Main photo <small>PNG, JPG or WEBP · up to 3 MB</small></span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onHeroUpload} />
        </label>
        <label className={fieldClass}>
          <span>Gallery photos ({draft.gallery.length}/8) <small>up to 8 photos · 3 MB each</small></span>
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={onGalleryUpload} />
        </label>
        <div className={styles.websiteGalleryList} aria-label="Current gallery photos">
          {draft.gallery.map((photo, index) => (
            <div className={styles.websiteGalleryItem} key={`${photo.name}-${photo.src}`}>
              <img src={photo.src} alt="" />
              <span>{photo.name}</span>
              <button type="button" aria-label={`Remove ${photo.name} from gallery`} onClick={() => onRemoveGalleryPhoto(index)}>Remove</button>
            </div>
          ))}
        </div>
        <label className={fieldClass}>
          <span>Shop address</span>
          <input value={draft.address} onChange={(event) => update({ address: event.target.value })} />
        </label>
        <label className={fieldClass}>
          <span>WhatsApp number</span>
          <input type="tel" value={draft.whatsapp} onChange={(event) => update({ whatsapp: event.target.value })} />
        </label>
        <label className={fieldClass}>
          <span>Pre-filled WhatsApp message</span>
          <input value={draft.whatsappMessage} onChange={(event) => update({ whatsappMessage: event.target.value })} />
        </label>
      </details>

      <div className={styles.websiteAutoData}>
        <strong>Already kept up to date for you</strong>
        <p>Services, prices, durations, opening hours and branding come from your shop settings and refresh automatically about every five minutes.</p>
      </div>
      {uploadError && <p className={styles.websiteUploadError} role="status">{uploadError}</p>}

      <div className={styles.websiteActions}>
        <button type="button" className={styles.websiteSecondaryButton} onClick={onPreview}>Preview draft</button>
        <button type="button" className={styles.websitePublishButton} onClick={onPublish} disabled={published && !hasUnpublishedChanges}>
          {published && !hasUnpublishedChanges ? "Published" : published ? "Publish changes" : "Publish website"}
        </button>
        {published && <button type="button" className={styles.websiteTextButton} onClick={onUnpublish}>Unpublish</button>}
      </div>
      <p className={styles.websitePublishNote} aria-live="polite">
        {!published
          ? "Draft only. Visitors continue to see your normal booking page until you publish."
          : hasUnpublishedChanges
            ? "Your changes are still a draft. The live page stays unchanged until you publish again."
            : "Published. Visitors see this version; future edits stay in draft until published."}
      </p>
    </section>
  )
}

function TenantWebsitePreview({
  site,
  mode,
  published,
  size,
  onSizeChange,
  onModeChange,
}: {
  site: WebsiteDraft
  mode: PreviewMode
  published: boolean
  size: PreviewSize
  onSizeChange: (size: PreviewSize) => void
  onModeChange: (mode: PreviewMode) => void
}) {
  const sectionId = (section: string) => `tenant-preview-${section}`

  return (
    <div className={styles.websitePreviewColumn}>
      <div className={styles.websitePreviewTools}>
        <div>
          <span className={styles.websiteEyebrow}>Customer view</span>
          <span className={styles.websitePreviewStatus} data-live={mode === "published" && published}>
            {mode === "published" && published ? "Published site" : "Draft preview"}
          </span>
        </div>
        <div className={styles.websitePreviewControls}>
          <div className={styles.websiteModeSwitch} role="group" aria-label="Website version">
            <button type="button" aria-pressed={mode === "draft"} onClick={() => onModeChange("draft")}>Draft</button>
            {published && <button type="button" aria-pressed={mode === "published"} onClick={() => onModeChange("published")}>Published</button>}
          </div>
          <div className={styles.websiteSizeSwitch} role="group" aria-label="Preview size">
          <button type="button" aria-pressed={size === "desktop"} onClick={() => onSizeChange("desktop")}>Desktop</button>
          <button type="button" aria-pressed={size === "phone"} onClick={() => onSizeChange("phone")}>Phone</button>
          </div>
        </div>
      </div>

      <div className={styles.websiteBrowser}>
        <div className={styles.websiteBrowserBar}>
          <span className={styles.websiteBrowserDots} aria-hidden="true"><i /><i /><i /></span>
          <span className={styles.websiteBrowserAddress}>{published ? "mzidos-barbershop.zozoweb.co.za" : "Preview · mzidos-barbershop.zozoweb.co.za"}</span>
          <span className={styles.websiteBrowserLock} aria-label="Secure website">●</span>
        </div>
        <div className={styles.tenantSiteScroll}>
          <article className={styles.tenantSite} data-size={size} style={{ "--tenant-accent": site.accent } as CSSProperties}>
            <header className={styles.tenantQueueNav}>
              <a className={styles.tenantBrand} href="#tenant-preview-top" aria-label="Mzido’s Barbershop home">
                <span className={styles.tenantBrandMark}>M</span>
                <span>Mzido&apos;s Barbershop</span>
              </a>
              <nav aria-label="Preview website navigation">
                {site.sections.services && <a href={`#${sectionId("services")}`}>Services</a>}
                {site.sections.hours && <a href={`#${sectionId("visit")}`}>Visit</a>}
              </nav>
              <span className={styles.tenantNavCta}>Book now</span>
            </header>

            <main id="tenant-preview-top">
              <section className={styles.tenantHero}>
                <div className={styles.tenantHeroCopy}>
                  <span className={styles.tenantKicker}>Book · Queue · Walk in</span>
                  <h2>{site.headline || "Welcome to our shop"}</h2>
                  <p>{site.subheadline}</p>
                  <div className={styles.tenantHeroActions}>
                    <span className={styles.tenantPrimaryCta}>Book now</span>
                    <span className={styles.tenantSecondaryCta}>Join the queue</span>
                  </div>
                  <small className={styles.tenantCtaNote}>Real buttons open the shop&apos;s booking and queue page; only enabled options appear.</small>
                </div>
                <img className={styles.tenantHeroImage} src={site.heroImage} alt="Barber welcoming a customer in a bright neighborhood barbershop" />
              </section>

              {site.sections.about && (
                <section className={styles.tenantAbout}>
                  <span className={styles.tenantKicker}>A little about us</span>
                  <h3>Good cuts. Good people.</h3>
                  <p>{site.about}</p>
                </section>
              )}

              {site.sections.services && (
                <section className={styles.tenantSiteSection} id={sectionId("services")}>
                  <div className={styles.tenantSectionHeading}><div><span className={styles.tenantKicker}>Made for you</span><h3>Services &amp; prices</h3></div><span>See all services</span></div>
                  <div className={styles.tenantServiceList}>
                    {SERVICES.map(([name, duration, price]) => (
                      <div className={styles.tenantServiceRow} key={name}>
                        <span><strong>{name}</strong><small>{duration}</small></span><b>{price}</b>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {site.sections.gallery && (
                <section className={styles.tenantSiteSection} id={sectionId("gallery")}>
                  <div className={styles.tenantSectionHeading}><div><span className={styles.tenantKicker}>Take a look around</span><h3>Good things happen here</h3></div><span>Shop gallery</span></div>
                  <div className={styles.tenantGallery}>
                    {site.gallery.slice(0, 8).map((photo) => <img key={`${photo.name}-${photo.src}`} src={photo.src} alt={photo.alt} />)}
                  </div>
                </section>
              )}

              {(site.sections.hours || site.sections.contact) && (
                <section className={styles.tenantVisit} id={sectionId("visit")}>
                  <div>
                    <span className={styles.tenantKicker}>Come through</span>
                    <h3>Visit us</h3>
                    {site.sections.contact && site.address.trim() && <><address>{site.address}</address><span className={styles.tenantMapLink}>Open in Maps ↗</span></>}
                    {site.sections.contact && site.whatsapp.trim() && <><span className={styles.tenantWhatsApp}>Chat on WhatsApp · {site.whatsapp}</span><small className={styles.tenantWhatsAppMessage}>“{site.whatsappMessage}”</small></>}
                  </div>
                  {site.sections.hours && <div className={styles.tenantHours}>
                    <h4>Opening hours</h4>
                    {HOURS.map(([day, hours]) => <p key={day}><span>{day}</span><strong>{hours}</strong></p>)}
                  </div>}
                </section>
              )}

              <section className={styles.tenantFinalCta}>
                <span className={styles.tenantKicker}>Your chair is waiting</span>
                <h3>Ready when you are.</h3>
                <span className={styles.tenantPrimaryCta}>Book or join the queue</span>
              </section>
            </main>
            <footer className={styles.tenantQueueFooter}>© 2026 Mzido&apos;s Barbershop <span>Powered by ZozoWeb</span></footer>
            {size === "phone" && <div className={styles.tenantStickyCta}><span>Book now</span><span>Join the queue</span></div>}
          </article>
        </div>
      </div>
      <p className={styles.websitePreviewFootnote}>The example business and prices are illustrative. A real tenant site uses that shop&apos;s connected services and hours; it does not show a live waiting count.</p>
    </div>
  )
}

export function LandingPageDemo() {
  const [draft, setDraft] = useState<WebsiteDraft>(DEFAULT_DRAFT)
  const [publishedSite, setPublishedSite] = useState<WebsiteDraft | null>(null)
  const [previewMode, setPreviewMode] = useState<PreviewMode>("draft")
  const [previewSize, setPreviewSize] = useState<PreviewSize>("desktop")
  const [uploadError, setUploadError] = useState("")
  const objectUrls = useRef<string[]>([])

  useEffect(() => () => objectUrls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const updateDraft = (patch: Partial<WebsiteDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setPreviewMode("draft")
  }

  const addObjectUrl = (file: File) => {
    const url = URL.createObjectURL(file)
    objectUrls.current.push(url)
    return url
  }

  const handleHeroUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 3 * 1024 * 1024) {
      setUploadError("That photo is over 3 MB. Choose a smaller image for this demo.")
      event.target.value = ""
      return
    }
    setUploadError("")
    updateDraft({ heroImage: addObjectUrl(file) })
    event.target.value = ""
  }

  const handleRemoveGalleryPhoto = (index: number) => {
    updateDraft({ gallery: draft.gallery.filter((_, photoIndex) => photoIndex !== index) })
  }

  const handleGalleryUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    const available = Math.max(0, 8 - draft.gallery.length)
    const accepted = files.filter((file) => file.size <= 3 * 1024 * 1024).slice(0, available)
    const rejectedCount = files.length - accepted.length
    const addedPhotos = accepted.map((file) => ({ src: addObjectUrl(file), alt: file.name, name: file.name }))
    if (rejectedCount > 0) setUploadError("Some photos were skipped. Gallery photos must be under 3 MB, with no more than eight in total.")
    else setUploadError("")
    if (addedPhotos.length) updateDraft({ gallery: [...draft.gallery, ...addedPhotos] })
    event.target.value = ""
  }

  const hasUnpublishedChanges = publishedSite !== null && JSON.stringify(draft) !== JSON.stringify(publishedSite)
  const published = publishedSite !== null
  const previewSite = previewMode === "published" && publishedSite ? publishedSite : draft

  return (
    <div className={styles.websiteDemo}>
      <div className={styles.websiteDemoIntro}>
        <span className={styles.websitePlanBadge}>Included with the Business plan</span>
        <p>A polished home for your shop, built from the services and opening hours you already manage. Preview it first, then publish when it feels right. This interactive example changes only this preview; it does not publish a real shop site.</p>
      </div>
      <div className={styles.websiteWorkspace}>
        <WebsiteEditor
          draft={draft}
          update={updateDraft}
          onHeroUpload={handleHeroUpload}
          onGalleryUpload={handleGalleryUpload}
          onRemoveGalleryPhoto={handleRemoveGalleryPhoto}
          uploadError={uploadError}
          published={published}
          hasUnpublishedChanges={hasUnpublishedChanges}
          onPreview={() => setPreviewMode("draft")}
          onPublish={() => { setPublishedSite({ ...draft, gallery: [...draft.gallery], sections: { ...draft.sections } }); setPreviewMode("published") }}
          onUnpublish={() => { setPublishedSite(null); setPreviewMode("draft") }}
        />
        <TenantWebsitePreview
          site={previewSite}
          mode={previewMode}
          published={published}
          size={previewSize}
          onSizeChange={setPreviewSize}
          onModeChange={setPreviewMode}
        />
      </div>
      <div className={styles.websiteAddressNote}>
        <strong>Where it lives</strong>
        <p>Your site gets a free <code>yourshop.zozoweb.co.za</code> address. Add the Custom domain module to use your own domain; when it is active, the free address redirects to it. Unpublish at any time and visitors return to your normal booking page.</p>
      </div>
    </div>
  )
}
