"use client"

// components/site/GalleryGrid.tsx
//
// Photo grid that opens full screen. Uses the browser's <dialog>, so Escape and focus handling come for free.
// Each photo is a real link, so it still opens if JavaScript hasn't loaded.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react"
import { ChevronLeft, ChevronRight, X } from "lucide-react"

export function GalleryGrid({ images, name }: { images: string[]; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // null while closed: the viewer is only in the page while someone is looking at a photo.
  const [at, setAt] = useState<number | null>(null)
  const many = images.length > 1
  const step = (by: number) => setAt((i) => (i === null ? i : (i + by + images.length) % images.length))
  const open = (e: MouseEvent, i: number) => {
    e.preventDefault()
    setAt(i)
  }
  useEffect(() => {
    if (at !== null && !dialog.current?.open) dialog.current?.showModal()
  }, [at])
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") step(1)
    if (e.key === "ArrowLeft") step(-1)
  }
  const round = "absolute grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/30"

  return (
    <>
      <div className="mt-8 grid auto-rows-[9rem] grid-cols-2 gap-2.5 sm:auto-rows-[12rem] sm:grid-cols-3 sm:gap-3 lg:auto-rows-[14rem] lg:grid-cols-4 lg:gap-4">
        {images.map((u, i) => (
          <a
            key={u}
            href={u}
            onClick={(e) => open(e, i)}
            aria-label={`Open photo ${i + 1} of ${images.length} from ${name}`}
            className={`group overflow-hidden rounded-2xl ${i === 0 ? (many ? "col-span-2 row-span-2" : "col-span-full row-span-2") : ""}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transform-none" />
          </a>
        ))}
      </div>
      {at !== null && (
        <dialog ref={dialog} onClose={() => setAt(null)} onKeyDown={keys} aria-label={`Photos from ${name}`} className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0">
          <div className="flex h-full w-full items-center justify-center p-4 sm:p-16" onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[at] ?? images[0]} alt={`Photo ${at + 1} from ${name}`} className="max-h-full max-w-full rounded-xl object-contain" />
            <button type="button" className={`${round} right-4 top-4`} onClick={() => dialog.current?.close()} aria-label="Close">
              <X size={22} aria-hidden="true" />
            </button>
            {many && (
              <>
                <button type="button" className={`${round} bottom-6 left-6`} onClick={() => step(-1)} aria-label="Previous photo">
                  <ChevronLeft size={24} aria-hidden="true" />
                </button>
                <button type="button" className={`${round} bottom-6 right-6`} onClick={() => step(1)} aria-label="Next photo">
                  <ChevronRight size={24} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </>
  )
}
