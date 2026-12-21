import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// These settings passed the scan test on an iPhone 12 Pro Max. It can't focus closer than 15 cm,
// so the preview is magnified: items fill the frame from a distance the lens can handle.
const ZOOM = 3
const MARGIN = 1.2
const MAX_WIDTH = 1400
const IGNORE_MS = 2500
const OPTIONS: ReaderOptions = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 }

let ready: Promise<unknown> | undefined
const load = () => (ready ??= Promise.resolve(prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true })))

export async function readCode(image: ImageData | Blob) {
  await load()
  const hit = (await readBarcodes(image, OPTIONS)).find((r) => r.isValid && r.text)
  return hit?.text ?? null
}

export interface Scanner { stop: () => void; pause: () => void; resume: (ignore?: string) => void; torch?: (on: boolean) => Promise<void> }

/**
 * Shows the rear camera in `video` and calls `onCode` once a barcode has been read twice in a row.
 * It then waits for `resume` with the camera still on, because iPhones may ask for permission at every start.
 */
export async function startScanner(video: HTMLVideoElement, frame: HTMLElement, onCode: (code: string) => void, onEnd: () => void): Promise<Scanner> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
  })
  let on = true
  let paused = false
  let ignored: string | undefined, ignoredUntil = 0
  const track = stream.getVideoTracks()[0]
  const stop = () => { on = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null }
  track.onended = () => { stop(); onEnd() }
  try {
    video.srcObject = stream
    video.style.transform = `scale(${ZOOM})`
    await video.play()
    await load()
  } catch (e) { stop(); throw e }
  const can = (track.getCapabilities?.() ?? {}) as { focusMode?: string[]; torch?: boolean }
  if (can.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  let last: string | null = null
  void (async () => {
    while (on) {
      if (!paused && video.videoWidth && video.clientWidth && frame.offsetWidth && !document.hidden) {
        const W = video.videoWidth, H = video.videoHeight
        // The part of the camera picture under the frame, plus a margin.
        const s = Math.max(video.clientWidth / W, video.clientHeight / H) * ZOOM
        const w = Math.min(W, (frame.offsetWidth * MARGIN) / s), h = Math.min(H, (frame.offsetHeight * MARGIN) / s)
        const k = Math.min(1, MAX_WIDTH / w)
        canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k))
        ctx.drawImage(video, (W - w) / 2, (H - h) / 2, w, h, 0, 0, canvas.width, canvas.height)
        const code = await readCode(ctx.getImageData(0, 0, canvas.width, canvas.height)).catch(() => null)
        if (!on) return
        if (code && code === ignored && Date.now() < ignoredUntil) ignoredUntil = Date.now() + IGNORE_MS
        else if (code && !paused) {
          if (code === last) { paused = true; last = null; onCode(code) } else last = code
        }
      }
      await new Promise((r) => setTimeout(r, 30))
    }
  })()
  // The item just handled is often still in view, so its code is skipped until it has been gone for a moment.
  const resume = (ignore?: string) => { ignored = ignore; ignoredUntil = Date.now() + IGNORE_MS; last = null; paused = false }
  return { stop, pause: () => { paused = true }, resume, torch: can.torch ? (light) => track.applyConstraints({ advanced: [{ torch: light } as MediaTrackConstraintSet] }) : undefined }
}
