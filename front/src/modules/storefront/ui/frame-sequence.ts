// A story drawn from numbered images on a canvas instead of a video (the technique of the NorTech page). Scrubbing a
// <video> from scroll waits on the computer's video decoder (20 to 100 ms per jump), which reads as stutter; an image
// already decoded is drawn at once. Four things keep it smooth and light:
//  - images arrive in an order that covers the whole story first (first, last, 1 in 16, 1 in 8… then all);
//  - only the images around the current position stay decoded (a sliding window), so memory stays small;
//  - between two images, the next one is drawn on top, semi transparent, by how far between them the scroll is;
//  - the drawn position eases towards the scroll's on every screen frame, so wheel steps do not jump.

export type FrameStats = { loaded: number; decoded: number; count: number; drawsPerSecond: number }

export type FrameSequence = {
  /** Where the story should be, 0 (start) to 1 (end). */
  setPosition: (fraction: number) => void
  /** The screen size changed. */
  resize: () => void
  stats: () => FrameStats
  destroy: () => void
}

type Options = {
  /** The address of image `index` (0 based). */
  url: (index: number) => string
  count: number
  /** The first image is on screen. */
  onReady: () => void
  /** The first image could not be loaded: nothing can be shown. */
  onFail: () => void
  /** How many decoded images to keep behind and ahead of the position (fewer on phones: less memory). */
  keep?: { behind: number; ahead: number }
}

const PARALLEL = 6
const DECODING = 4
const EASE = 0.2
const MAX_DPR = 1.5

export function playFrames(canvas: HTMLCanvasElement, { url, count, onReady, onFail, keep = { behind: 14, ahead: 30 } }: Options): FrameSequence {
  const BEHIND = keep.behind, AHEAD = keep.ahead
  const ctx = canvas.getContext("2d")
  const files: (Blob | undefined)[] = new Array(count)
  const decoded = new Map<number, ImageBitmap | "pending">()
  const controller = new AbortController()
  let loaded = 0, decoding = 0, center = 0
  let target = 0, current = 0, drawn = -1
  let ready = false, stopped = false, frame = 0
  let draws = 0, drawsPerSecond = 0, lastSecond = performance.now()

  // ---- loading: the whole story coarsely first, then the gaps ----
  const order = [0, count - 1]
  const seen = new Set(order)
  for (let step = 16; step >= 1; step >>= 1) for (let k = 0; k < count; k += step) if (!seen.has(k)) { seen.add(k); order.push(k) }
  let next = 0
  const pump = () => {
    if (stopped || next >= order.length) return
    const k = order[next++]
    fetch(url(k), { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.blob() })
      .then((blob) => { files[k] = blob; loaded++; keepNear(center); pump() })
      .catch((error: unknown) => {
        if ((error as Error).name === "AbortError") return
        if (k === 0 && !ready) { stopped = true; onFail(); return }
        pump()
      })
  }
  for (let i = 0; i < PARALLEL; i++) pump()

  // ---- decoding: only the images near the position ----
  function keepNear(at: number) {
    if (stopped) return
    const lo = Math.max(0, at - BEHIND), hi = Math.min(count - 1, at + AHEAD)
    for (const [k, image] of Array.from(decoded)) if (image !== "pending" && (k < lo - 4 || k > hi + 4)) { image.close(); decoded.delete(k) }
    for (let d = 0; d <= AHEAD && decoding < DECODING; d++) {
      for (const k of [at + d, at - d]) {
        if (k < lo || k > hi || decoded.has(k) || !files[k] || decoding >= DECODING) continue
        decoded.set(k, "pending"); decoding++
        createImageBitmap(files[k]!)
          .then((image) => {
            decoding--
            if (stopped || decoded.get(k) !== "pending") { image.close(); return }
            decoded.set(k, image); drawn = -1
            keepNear(center)
          })
          .catch(() => { decoding--; decoded.delete(k) })
      }
    }
  }
  const imageAt = (k: number) => { const image = decoded.get(k); return image && image !== "pending" ? image : null }
  const nearest = (k: number) => {
    for (let d = 1; d < count; d++) { const a = imageAt(k - d); if (a) return a; const b = imageAt(k + d); if (b) return b }
    return null
  }

  // ---- drawing ----
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr)
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; drawn = -1 }
  }
  function draw() {
    if (!ctx) return
    const f = Math.min(Math.max(current, 0), 1) * (count - 1)
    if (Math.abs(f - drawn) < 0.02) return
    const i = Math.floor(f), between = f - i
    center = i; keepNear(i)
    const exact = imageAt(i)
    const base = exact ?? nearest(i)
    if (!base) return
    const over = exact && between > 0.02 ? imageAt(Math.min(i + 1, count - 1)) : null
    // like object-fit: cover, centred
    const cw = canvas.width, ch = canvas.height, scale = Math.max(cw / base.width, ch / base.height)
    const dw = base.width * scale, dh = base.height * scale, dx = (cw - dw) / 2, dy = (ch - dh) / 2
    ctx.globalAlpha = 1; ctx.drawImage(base, dx, dy, dw, dh)
    if (over) { ctx.globalAlpha = between; ctx.drawImage(over, dx, dy, dw, dh); ctx.globalAlpha = 1 }
    drawn = exact ? f : -1
    draws++
    if (!ready && exact) { ready = true; onReady() }
  }
  const loop = () => {
    if (stopped) return
    current += (target - current) * EASE
    if (Math.abs(target - current) < 0.0002) current = target
    draw()
    const now = performance.now()
    if (now - lastSecond >= 1000) { drawsPerSecond = Math.round(draws * 1000 / (now - lastSecond)); draws = 0; lastSecond = now }
    frame = requestAnimationFrame(loop)
  }
  resize()
  frame = requestAnimationFrame(loop)

  return {
    setPosition: (fraction) => { target = Math.min(Math.max(fraction, 0), 1) },
    resize,
    stats: () => ({ loaded, decoded: Array.from(decoded.values()).filter((image) => image !== "pending").length, count, drawsPerSecond }),
    destroy: () => {
      stopped = true
      controller.abort()
      cancelAnimationFrame(frame)
      for (const image of Array.from(decoded.values())) if (image !== "pending") image.close()
      decoded.clear()
    },
  }
}
