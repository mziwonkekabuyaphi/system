"use client"

// Client pieces of the /menu/[slug] digital menu: search and the tap-to-enlarge product photo.
import { useRef, useState, type ReactNode } from "react"

/** Hides rows by name. Uses the `hidden` attribute so it stacks with the diet filter (which uses style.display). */
export function MenuSearch() {
  const [q, setQ] = useState("")
  const [none, setNone] = useState(false)
  const search = (value: string) => {
    setQ(value)
    const term = value.trim().toLowerCase()
    let shown = 0
    document.querySelectorAll<HTMLElement>("[data-group]").forEach((group) => {
      let any = false
      group.querySelectorAll<HTMLElement>("li[data-name]").forEach((li) => {
        li.hidden = !li.dataset.name!.includes(term)
        if (!li.hidden) any = true
      })
      group.hidden = !any
      if (any) shown++
    })
    setNone(shown === 0 && term !== "")
  }
  return (
    <div>
      <input type="search" value={q} onChange={(e) => search(e.target.value)} aria-label="Search the menu" placeholder="Search the menu"
        className="min-h-12 w-full rounded-2xl border border-black/20 bg-white px-4 text-base text-slate-900" />
      <p role="status" className="text-sm">{none ? <span className="mt-2 block">Nothing matches “{q}”.</span> : ""}</p>
    </div>
  )
}

/** The product photo (or a letter tile when there is none). Tap for the large view. */
export function ItemPhoto({ name, src, description, price, children }: { name: string; src?: string | null; description?: string | null; price: string; children?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const picture = (cls: string) =>
    src ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" loading="lazy" className={`${cls} object-cover`} />
    ) : (
      <span aria-hidden className={`${cls} flex items-center justify-center text-5xl font-bold`} style={{ background: "#E4E8F0", color: "#111827" }}>
        {name.charAt(0)}
      </span>
    )
  return (
    <>
      <button type="button" aria-label={`View ${name}`} onClick={() => ref.current?.showModal()} className="block w-full">
        {picture("aspect-square w-full")}
      </button>
      <dialog ref={ref} aria-label={name} onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
        className="m-auto w-[min(92vw,26rem)] overflow-hidden rounded-3xl p-0 backdrop:bg-black/70">
        {picture("aspect-square w-full")}
        <div className="space-y-3 p-5">
          <p className="text-2xl font-bold">{name}</p>
          {description && <p className="text-sm text-slate-600">{description}</p>}
          <div className="flex items-center justify-between gap-3">
            <b className="text-xl">{price}</b>
            <div onClick={() => ref.current?.close()}>{children}</div>
          </div>
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 w-full rounded-full border font-semibold">Back to menu</button>
        </div>
      </dialog>
    </>
  )
}
