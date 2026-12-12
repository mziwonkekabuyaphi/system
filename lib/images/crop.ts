// lib/images/crop.ts
//
// The maths behind the image cropper (components/admin/ImagePicker.tsx), kept free of the DOM so it can be tested
// on its own (tools/image-check/crop.test.ts).
//
// Everything is in SOURCE pixels (the uploaded photo's own pixels). A crop is a window with a fixed aspect ratio
// (width / height) sliding over the photo:
//   * zoom 1 is the biggest window that still fits inside the photo ("cover"); zoom 2 shows half as much, and so on;
//   * (cx, cy) is the window's centre, always clamped so the window never leaves the photo.

export interface CropState {
  zoom: number
  cx: number
  cy: number
}
export interface CropRect {
  x: number
  y: number
  w: number
  h: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4

/** The window at zoom 1: the largest rectangle of this aspect ratio that fits inside the photo. */
export function baseWindow(width: number, height: number, aspect: number): { w: number; h: number } {
  if (width / height > aspect) return { w: height * aspect, h: height }
  return { w: width, h: width / aspect }
}

/** Keeps zoom in range and the window inside the photo. */
export function clampCrop(width: number, height: number, aspect: number, s: CropState): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(s.zoom) ? s.zoom : MIN_ZOOM))
  const base = baseWindow(width, height, aspect)
  const w = base.w / zoom
  const h = base.h / zoom
  const cx = Math.min(width - w / 2, Math.max(w / 2, Number.isFinite(s.cx) ? s.cx : width / 2))
  const cy = Math.min(height - h / 2, Math.max(h / 2, Number.isFinite(s.cy) ? s.cy : height / 2))
  return { zoom, cx, cy }
}

export function initialCrop(width: number, height: number, aspect: number): CropState {
  return clampCrop(width, height, aspect, { zoom: 1, cx: width / 2, cy: height / 2 })
}

/** The window as a rectangle in source pixels. */
export function cropRect(width: number, height: number, aspect: number, s: CropState): CropRect {
  const c = clampCrop(width, height, aspect, s)
  const base = baseWindow(width, height, aspect)
  const w = base.w / c.zoom
  const h = base.h / c.zoom
  return { x: c.cx - w / 2, y: c.cy - h / 2, w, h }
}

/**
 * Drag the PICTURE by a fraction of the frame (dx = 0.1 means "10% of the frame's width to the right").
 * Dragging the picture right moves the window left, so the centre moves the other way.
 */
export function dragCrop(width: number, height: number, aspect: number, s: CropState, dx: number, dy: number): CropState {
  const r = cropRect(width, height, aspect, s)
  return clampCrop(width, height, aspect, { zoom: s.zoom, cx: s.cx - dx * r.w, cy: s.cy - dy * r.h })
}

/** Move the WINDOW by a fraction of its own size (what the arrow keys do). */
export function nudgeCrop(width: number, height: number, aspect: number, s: CropState, dx: number, dy: number): CropState {
  const r = cropRect(width, height, aspect, s)
  return clampCrop(width, height, aspect, { zoom: s.zoom, cx: s.cx + dx * r.w, cy: s.cy + dy * r.h })
}

/** Change zoom around the current centre. */
export function zoomCrop(width: number, height: number, aspect: number, s: CropState, zoom: number): CropState {
  return clampCrop(width, height, aspect, { ...s, zoom })
}

/** Output size: never larger than the window itself (no upscaling) and never wider than maxWidth. */
export function outputSize(rect: CropRect, aspect: number, maxWidth: number): { w: number; h: number } {
  const w = Math.max(1, Math.min(Math.floor(maxWidth), Math.floor(rect.w)))
  return { w, h: Math.max(1, Math.round(w / aspect)) }
}
