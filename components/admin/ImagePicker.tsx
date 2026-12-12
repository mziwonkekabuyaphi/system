"use client"

// components/admin/ImagePicker.tsx
//
// Choose a picture, crop it to the shape the public site shows it in, and hand the form a small ready-to-upload File.
// Used for event banners and VVIP table images; any other form that uploads a picture can use it too.
//
//   * Drag the picture (or use the arrow keys) to choose what stays in the frame; the slider zooms.
//   * What you see in the frame is exactly what is stored and what visitors see, so nothing is cropped a second time.
//   * The result is resized to `maxWidth` and saved as WebP in the browser, so a 10 MB phone photo uploads in a moment.
//
// The form keeps its own Save button. While a crop is open (not yet "Use this crop") the picker reports `onPendingChange(true)`
// so the form can ask the person to finish it instead of silently saving without the picture.

import { useCallback, useEffect, useRef, useState } from "react"

import { BTN_GHOST, BTN_PRIMARY, FOCUS, Icon, LABEL } from "@/app/admin/events/ui"
import { MAX_ZOOM, MIN_ZOOM, cropRect, dragCrop, initialCrop, nudgeCrop, zoomCrop, type CropState } from "@/lib/images/crop"
import { ACCEPTED_IMAGE_TYPES, MAX_SOURCE_BYTES, decodeImage, renderVariants, type DecodedImage } from "@/lib/images/client"

/** The shape the public Events page shows pictures in (16:9), so one crop suits the banner, the table card and past events. */
export const WIDE = 16 / 9

type Mode = "idle" | "cropping" | "done"

export function ImagePicker({
  id,
  label,
  current,
  onChange,
  onPendingChange,
  aspect = WIDE,
  noun = "image",
  hint,
}: {
  /** Unique within the form; ties the label to the chooser. */
  id: string
  label: string
  /** The picture already saved, if any (shown until a new one is made). */
  current: string | null
  /** The cropped file to upload and its small version, or null when there is nothing new. Send them as "file" and "thumb". */
  onChange: (file: File | null, thumb: File | null) => void
  /** True while a crop is open and not yet confirmed. */
  onPendingChange?: (pending: boolean) => void
  aspect?: number
  /** "banner", "image"...: used in button and status text. */
  noun?: string
  hint?: string
}) {
  const [mode, setMode] = useState<Mode>("idle")
  const [source, setSource] = useState<{ image: DecodedImage; url: string; name: string } | null>(null)
  const [crop, setCrop] = useState<CropState>({ zoom: 1, cx: 0, cy: 0 })
  const [result, setResult] = useState<{ url: string; bytes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  /** The crop behind the file already handed to the form, so Cancel on a re-adjust puts it back. */
  const applied = useRef<{ crop: CropState; source: NonNullable<typeof source> } | null>(null)

  // Object URLs hold memory until revoked. A form session makes only a few, and Cancel can bring an earlier one back,
  // so they are all released together when the picker goes away.
  const urls = useRef<string[]>([])
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = [] }, [])
  const track = (file: Blob) => {
    const u = URL.createObjectURL(file)
    urls.current.push(u)
    return u
  }

  const setPending = useCallback((p: boolean) => onPendingChange?.(p), [onPendingChange])
  useEffect(() => () => onPendingChange?.(false), [onPendingChange])

  async function choose(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = ""
    if (!file) return
    setError(null)
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return setError("Use a PNG, JPG or WebP image.")
    if (file.size > MAX_SOURCE_BYTES) return setError("That photo is over 25 MB. Choose a smaller one.")
    setBusy(true)
    try {
      const image = await decodeImage(file)
      setSource({ image, url: track(file), name: file.name })
      setCrop(initialCrop(image.width, image.height, aspect))
      setMode("cropping")
      setPending(true)
    } catch {
      setError("That file couldn't be opened as a picture. Try a different one.")
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (!source) return
    setBusy(true)
    setError(null)
    try {
      const { full, thumb } = await renderVariants(source.image, aspect, crop)
      setResult({ url: track(full), bytes: full.size + thumb.size })
      applied.current = { crop, source }
      onChange(full, thumb)
      setMode("done")
      setPending(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "The image couldn't be prepared. Try a different photo.")
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    // Back to whatever was there before this chooser opened: a finished crop, or the saved picture.
    if (result && applied.current) {
      setSource(applied.current.source)
      setCrop(applied.current.crop)
    } else setSource(null)
    setMode(result ? "done" : "idle")
    setPending(false)
  }

  function remove() {
    setSource(null)
    setResult(null)
    applied.current = null
    setMode("idle")
    setPending(false)
    onChange(null, null)
  }

  // ---- dragging and keyboard ----
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!source) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY }
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!source || !drag.current || !frame.current) return
    const box = frame.current.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    const dx = (e.clientX - drag.current.x) / box.width
    const dy = (e.clientY - drag.current.y) / box.height
    drag.current = { x: e.clientX, y: e.clientY }
    setCrop((c) => dragCrop(source.image.width, source.image.height, aspect, c, dx, dy))
  }
  function onPointerUp() {
    drag.current = null
  }
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!source) return
    const step = e.shiftKey ? 0.25 : 0.06
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const m = moves[e.key]
    if (!m) return
    e.preventDefault()
    setCrop((c) => nudgeCrop(source.image.width, source.image.height, aspect, c, m[0], m[1]))
  }

  const frameStyle = { aspectRatio: String(aspect) }
  const chooser = (text: string) => (
    <label className={`${BTN_GHOST} cursor-pointer focus-within:ring-2 ${FOCUS}`}>
      <Icon name="cloud-arrow-up" /> {text}
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        className="sr-only"
        disabled={busy}
        onChange={(e) => void choose(e.target.files?.[0])}
      />
    </label>
  )

  const shown = mode === "done" && result ? result.url : current

  return (
    <div>
      <span className={LABEL} id={`${id}-label`}>{label}</span>

      {mode === "cropping" && source ? (
        <div className="space-y-3">
          <div
            ref={frame}
            role="group"
            tabIndex={0}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-help`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            style={{ ...frameStyle, touchAction: "none" }}
            className={`relative w-full cursor-grab select-none overflow-hidden rounded-xl border border-stone-200 bg-stone-500/10 active:cursor-grabbing ${FOCUS}`}
          >
            {(() => {
              const r = cropRect(source.image.width, source.image.height, aspect, crop)
              return (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL, not a static asset
                <img
                  src={source.url}
                  alt=""
                  draggable={false}
                  style={{
                    position: "absolute",
                    maxWidth: "none",
                    width: `${(source.image.width / r.w) * 100}%`,
                    left: `${(-r.x / r.w) * 100}%`,
                    top: `${(-r.y / r.h) * 100}%`,
                  }}
                />
              )
            })()}
          </div>
          <p id={`${id}-help`} className="text-xs text-stone-500">
            Drag the picture to choose what shows, or focus it and use the arrow keys. This is exactly how visitors will see it.
          </p>
          <div className="flex items-center gap-3">
            <label htmlFor={`${id}-zoom`} className="text-xs font-medium text-stone-500">Zoom</label>
            <input
              id={`${id}-zoom`}
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={crop.zoom}
              onChange={(e) => setCrop((c) => zoomCrop(source.image.width, source.image.height, aspect, c, Number(e.target.value)))}
              className={`flex-1 ${FOCUS}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={() => void confirm()} disabled={busy}>
              {busy ? "Preparing…" : "Use this crop"}
            </button>
            <button type="button" className={BTN_GHOST} onClick={cancel} disabled={busy}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- Storage URL or local preview, not a static asset
            <img src={shown} alt={`${label} preview`} style={frameStyle} className="w-full rounded-xl border border-stone-200 object-cover" />
          ) : (
            <div style={frameStyle} className="grid w-full place-items-center rounded-xl border border-dashed border-stone-300 text-sm text-stone-500">
              No {noun} yet
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {chooser(shown ? `Replace ${noun}` : `Upload ${noun === "image" ? "an" : "a"} ${noun}`)}
            {mode === "done" && source && (
              <button type="button" className={BTN_GHOST} onClick={() => { setMode("cropping"); setPending(true) }} disabled={busy}>
                <Icon name="crop-simple" /> Adjust crop
              </button>
            )}
            {mode === "done" && (
              <button type="button" className={BTN_GHOST} onClick={remove} disabled={busy}>
                <Icon name="xmark" /> {current ? "Keep current" : "Remove"}
              </button>
            )}
            {mode === "done" && result && <span className="text-xs text-stone-500">Ready · {formatBytes(result.bytes)}</span>}
          </div>
          <p className="text-xs text-stone-500">{hint ?? "PNG, JPG or WebP. Any size: we crop it to 16:9 and shrink it for you."}</p>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`
}
