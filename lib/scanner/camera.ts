// lib/scanner/camera.ts
//
// QR camera reader shared by the gate and booking scanners. Built for speed:
//   1. Chrome / Android (and anything else with the native BarcodeDetector): the phone's own QR
//      decoder runs on every video frame, on the whole frame, with no box to line up. This is the
//      fast path and typically reads a ticket in well under a second.
//   2. Everything else (iPhone Safari today): the html5-qrcode library, scanning the whole frame
//      at a higher frame rate than the Classic scanner uses.
// The camera stays open between tickets; only the result screen changes.

const QR_LIB_URL = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js"

interface Html5Reader {
  start(camera: unknown, config: unknown, onSuccess: (text: string) => void, onError?: (m: string) => void): Promise<unknown>
  stop(): Promise<unknown>
  clear(): void
  applyVideoConstraints(c: MediaTrackConstraints): Promise<unknown>
}
type Html5Ctor = new (elementId: string, verbose?: boolean) => Html5Reader

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>
}
interface NativeDetectorCtor {
  new (opts?: { formats?: string[] }): NativeDetector
  getSupportedFormats?: () => Promise<string[]>
}

declare global {
  interface Window {
    Html5Qrcode?: Html5Ctor
    BarcodeDetector?: NativeDetectorCtor
  }
}

export interface CameraHandle {
  stop(): Promise<void>
  /** Resolves true when the torch changed, false when this camera has none. */
  setTorch(on: boolean): Promise<boolean>
  readonly engine: "native" | "library"
}

let libLoading: Promise<void> | null = null
/** Start fetching the fallback library early (the Express page calls this on load when the native reader is missing). */
export function preloadQrLibrary(): Promise<void> {
  if (window.Html5Qrcode) return Promise.resolve()
  if (!libLoading) {
    libLoading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script")
      script.src = QR_LIB_URL
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        libLoading = null
        script.remove()
        reject(new Error("Couldn't load the camera scanner. Check your connection."))
      }
      document.head.appendChild(script)
    })
  }
  return libLoading
}

async function nativeSupported(): Promise<boolean> {
  const BD = window.BarcodeDetector
  if (!BD) return false
  try {
    const formats = (await BD.getSupportedFormats?.()) ?? []
    return formats.includes("qr_code")
  } catch {
    return false
  }
}

export async function startCamera(opts: {
  host: HTMLElement
  hostId: string
  facing: "environment" | "user"
  onCode: (text: string) => void
}): Promise<CameraHandle> {
  const { host, hostId, facing, onCode } = opts
  host.innerHTML = ""

  if (await nativeSupported()) {
    return startNative(host, facing, onCode)
  }
  await preloadQrLibrary()
  if (!window.Html5Qrcode) throw new Error("Couldn't load the camera scanner.")
  return startLibrary(window.Html5Qrcode, hostId, facing, onCode)
}

async function startNative(host: HTMLElement, facing: "environment" | "user", onCode: (t: string) => void): Promise<CameraHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  })
  const track = stream.getVideoTracks()[0]
  // Keep it sharp on a moving phone. Not every camera accepts this; that's fine.
  try {
    await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet] })
  } catch {
    /* optional */
  }

  const video = document.createElement("video")
  video.playsInline = true
  video.muted = true
  video.autoplay = true
  video.setAttribute("playsinline", "true")
  video.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover"
  video.srcObject = stream
  host.appendChild(video)
  await video.play().catch(() => {})

  const Detector = window.BarcodeDetector as NativeDetectorCtor
  const detector = new Detector({ formats: ["qr_code"] })

  let running = true
  let inFlight = false
  const loop = async () => {
    if (!running) return
    if (!inFlight && video.readyState >= 2) {
      inFlight = true
      try {
        const codes = await detector.detect(video)
        const text = codes[0]?.rawValue
        if (text && running) onCode(text)
      } catch {
        /* a bad frame: try the next one */
      }
      inFlight = false
    }
    if (!running) return
    const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => void loop())
    else requestAnimationFrame(() => void loop())
  }
  void loop()

  return {
    engine: "native",
    async stop() {
      running = false
      stream.getTracks().forEach((t) => t.stop())
      video.srcObject = null
      video.remove()
    },
    async setTorch(on: boolean) {
      try {
        const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined
        if (!caps?.torch) return false
        await track.applyConstraints({ advanced: [{ torch: on } as unknown as MediaTrackConstraintSet] })
        return true
      } catch {
        return false
      }
    },
  }
}

async function startLibrary(Ctor: Html5Ctor, hostId: string, facing: "environment" | "user", onCode: (t: string) => void): Promise<CameraHandle> {
  const reader = new Ctor(hostId, false)
  await reader.start(
    { facingMode: facing },
    {
      fps: 24,
      // No qrbox: the whole frame is read, so nobody has to line the code up inside a square.
      disableFlip: false,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      formatsToSupport: [0], // QR only
      videoConstraints: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    },
    onCode,
  )
  return {
    engine: "library",
    async stop() {
      try {
        await reader.stop()
        reader.clear()
      } catch {
        /* already stopped */
      }
    },
    async setTorch(on: boolean) {
      try {
        await reader.applyVideoConstraints({ advanced: [{ torch: on }] } as unknown as MediaTrackConstraints)
        return true
      } catch {
        return false
      }
    },
  }
}
