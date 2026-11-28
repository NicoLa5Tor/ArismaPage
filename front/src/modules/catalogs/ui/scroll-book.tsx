"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { CaretLeft, CaretRight } from "@phosphor-icons/react"
import type { Catalog } from "../domain/catalog"
import { bookPage } from "../domain/layout"
import type { Spread } from "../domain/spreads"
import type { CatalogText } from "../domain/text"
import type { LensHit } from "./magnifier"
import { ReadPage } from "./reading-view"

type Props = {
  catalog: Catalog
  text: CatalogText | null
  textFailed: boolean
  marks: string[]
  /** Size of the area the book lives in. */
  area: { width: number; height: number }
  initialPage: number
  /** Ask to go to a page (`at` makes the same page ask again). */
  target: { page: number; at: number } | null
  /** The lens is on: the pointer feeds it with the page and the spot under it. */
  lens: boolean
  onLens: (hit: LensHit | null) => void
  /** The wheel turned while the lens is on: it is for the lens, not for the pages. */
  onLensWheel: (deltaY: number) => void
  onPage: (page: number) => void
  onSpread: (spread: Spread) => void
  /** The cover is drawn. */
  onReady: () => void
}

const DEPTH = 0.15 // px between leaves, so they stack in order
const EDGE = 0.16 // a click on this share of a page, at its outer side, turns it
const DRAG = 0.6 // share of a page width the finger travels to turn one leaf
const FLICK = 0.35 // px per ms: a swipe this fast turns the leaf whatever the distance
const nothing = () => {}
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

function Face({ side, n, near, lite, catalog, text, textFailed, marks, onReady }: { side: "front" | "back"; n: number | null; near: boolean; lite: boolean } & Pick<Props, "catalog" | "text" | "textFailed" | "marks"> & { onReady: () => void }) {
  return (
    <div className={`sb-face is-${side}`} data-page={n ?? undefined}>
      {n !== null && near && <ReadPage catalog={catalog} n={n} text={text} textFailed={textFailed} marks={marks} lite={lite} onReady={n === 1 ? onReady : nothing} />}
      <div className="sb-shade" data-shade={side} />
    </div>
  )
}

/**
 * The catalog as a book whose pages turn: a GSAP timeline turns one leaf per step, and every leaf hinges on the spine and
 * carries its two pages (front and back), drawn as HTML. With a mouse the timeline is scrubbed by a tall invisible scroll
 * layer; on a touch screen the finger drags the leaf itself (scrolling fights the momentum of the phone and the leaf
 * shivers), one leaf per swipe. Only the leaves near the open spread get their content, so a long catalog stays light, and
 * on a phone they are light pages: the one full image, no second image swapping in.
 */
export function ScrollBook({ catalog, text, textFailed, marks, area, initialPage, target, lens, onLens, onLensWheel, onPage, onSpread, onReady }: Props) {
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches)
  const { columns, width: pw, height: ph } = bookPage(area, catalog.ratio)
  const lite = touch || columns === 1
  const NEAR = touch ? 3 : 2 // leaves around the open spread that have their real content
  const n = catalog.pages
  const leaves = useMemo(
    () => (columns === 2
      ? Array.from({ length: Math.ceil(n / 2) }, (_, i) => ({ front: 2 * i + 1, back: 2 * i + 2 <= n ? 2 * i + 2 : null }))
      : Array.from({ length: n }, (_, i) => ({ front: i + 1, back: null as number | null }))),
    [n, columns],
  )
  const L = leaves.length
  // open book: every leaf turns. One page at a time: the last page has nothing behind it to uncover.
  const range = columns === 2 ? L : L - 1
  const step = Math.max(140, Math.round(area.height * 0.3))

  const spreadAt = (s: number): Spread => (columns === 2
    ? { left: s > 0 ? leaves[s - 1].back : null, right: s < L ? leaves[s].front : null }
    : { left: null, right: s < L ? leaves[s].front : null })
  const spreadOfPage = (page: number) => clamp(columns === 2 ? Math.floor(page / 2) : page - 1, 0, range)
  const pageOfSpread = (s: number) => (columns === 2 ? (s === 0 ? 1 : Math.min(2 * s, n)) : s + 1)

  const scroller = useRef<HTMLDivElement>(null)
  const book = useRef<HTMLDivElement>(null)
  const leafEls = useRef<(HTMLDivElement | null)[]>([])
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const turning = useRef<gsap.core.Tween | null>(null)
  const settled = useRef(spreadOfPage(initialPage)) // the spread the book is on (rounded)
  const progress = useRef(0) // where the book is, in spreads (0 to range)
  const [center, setCenter] = useState(settled.current)
  const [zoomed, setZoomed] = useState(false) // the phone is pinch-zoomed: one finger pans the page, it does not turn leaves

  /** The book moved to `p` (in spreads): when it passes half a leaf, the open spread changes. */
  const follow = (p: number) => {
    progress.current = p
    const s = clamp(Math.round(p), 0, range)
    if (s === settled.current) return
    settled.current = s
    setCenter(s)
    onPage(pageOfSpread(s))
    onSpread(spreadAt(s))
  }

  // the timeline of the whole book
  useLayoutEffect(() => {
    const el = scroller.current
    const stage = book.current
    if (!el || !stage) return
    gsap.registerPlugin(ScrollTrigger)
    if (!touch) el.scrollTop = settled.current * step
    const context = gsap.context(() => {
      const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } })
      leaves.slice(0, range).forEach((_, i) => {
        const leaf = leafEls.current[i]
        if (!leaf) return
        gsap.set(leaf, { z: -i * DEPTH })
        tl.to(leaf, { rotateY: -180, duration: 1 }, i)
        tl.to(leaf, { z: i * DEPTH, duration: 0.5 }, i)
        // the paper darkens a little as it passes: the front first, the back as it lands
        tl.fromTo(leaf.querySelector('[data-shade="front"]'), { opacity: 0 }, { opacity: 0.32, duration: 0.5 }, i)
        tl.fromTo(leaf.querySelector('[data-shade="back"]'), { opacity: 0.32 }, { opacity: 0, duration: 0.5 }, i + 0.5)
      })
      for (let i = range; i < L; i++) if (leafEls.current[i]) gsap.set(leafEls.current[i], { z: -i * DEPTH })
      if (columns === 2) {
        // the cover alone is centred; opened, the spine is the centre; closed on the back cover, that is centred
        tl.fromTo(stage, { x: -pw / 2 }, { x: 0, duration: 1 }, 0)
        tl.to(stage, { x: pw / 2, duration: 1 }, L - 1)
      }
      tl.progress(range ? settled.current / range : 0)
      timeline.current = tl
      if (touch) {
        // the finger (or a tween) moves the timeline itself
        tl.eventCallback("onUpdate", () => follow(tl.progress() * range))
        return
      }
      ScrollTrigger.create({
        scroller: el,
        animation: tl,
        start: 0,
        end: () => range * step,
        scrub: reduced() ? true : 0.6,
        snap: range ? { snapTo: (value: number) => Math.round(value * range) / range, duration: { min: 0.2, max: 0.7 }, delay: 0.12, ease: "power2.inOut" } : undefined,
        onUpdate: (self) => follow(self.progress * range),
      })
    }, el)
    progress.current = settled.current
    onSpread(spreadAt(settled.current))
    return () => {
      turning.current?.kill()
      timeline.current = null
      context.revert()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaves, columns, pw, ph, step, touch])

  /** Touch: take the book to spread `s`, turning the leaves (or at once, for a long jump or with reduced motion). */
  const turnTo = (s: number) => {
    const tl = timeline.current
    if (!tl || !range) return
    const to = clamp(s, 0, range)
    const far = Math.abs(to - progress.current)
    turning.current?.kill()
    if (reduced() || far > 3) { tl.progress(to / range); return }
    turning.current = gsap.to(tl, { progress: to / range, duration: clamp(0.35 + far * 0.2, 0.35, 0.9), ease: "power3.out" })
  }

  // go to a page asked from outside (thumbnails, search, the address)
  useEffect(() => {
    if (!target) return
    if (touch) turnTo(spreadOfPage(target.page))
    else scroller.current?.scrollTo({ top: spreadOfPage(target.page) * step, behavior: "auto" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  // with the lens on, the wheel grows or shrinks it instead of moving the pages
  useEffect(() => {
    const el = scroller.current
    if (!el || !lens) return
    const wheel = (event: WheelEvent) => { event.preventDefault(); onLensWheel(event.deltaY) }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => el.removeEventListener("wheel", wheel)
  }, [lens, onLensWheel])

  // pinch-zoomed in, the finger is for moving around the enlarged page
  useEffect(() => {
    const view = window.visualViewport
    if (!touch || !view) return
    const check = () => setZoomed(view.scale > 1.05)
    view.addEventListener("resize", check)
    return () => view.removeEventListener("resize", check)
  }, [touch])

  const go = (delta: number) => {
    if (touch) { turnTo(Math.round(progress.current) + delta); return }
    scroller.current?.scrollTo({ top: clamp(settled.current + delta, 0, range) * step, behavior: reduced() ? "auto" : "smooth" })
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement
      if (el.closest("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "PageDown" || event.key === " ") { event.preventDefault(); go(1) }
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "PageUp") { event.preventDefault(); go(-1) }
      else if (event.key === "Home") { event.preventDefault(); go(-range) }
      else if (event.key === "End") { event.preventDefault(); go(range) }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, step, touch])

  /** Which page is under the pointer, and where on it (0 to 1), when the book is at rest on a spread. */
  const pageAt = (x: number, y: number) => {
    if (Math.abs(progress.current - Math.round(progress.current)) > 0.04) return null
    const rect = book.current?.getBoundingClientRect() // the right half, as drawn (enlarged too): its left edge is the spine
    if (!rect || y < rect.top || y > rect.bottom) return null
    const spread = spreadAt(settled.current)
    const w = rect.width
    const h = rect.height
    const onLeft = columns === 2 && x < rect.left
    if (!onLeft && x > rect.right) return null
    if (onLeft && x < rect.left - w) return null
    const page = onLeft ? spread.left : spread.right
    if (!page) return null
    const left = onLeft ? rect.left - w : rect.left
    return { page, fx: clamp((x - left) / w, 0, 1), fy: clamp((y - rect.top) / h, 0, 1), onLeft, w, h }
  }

  const onMove = (event: React.PointerEvent) => {
    if (!lens || event.pointerType !== "mouse") return
    const hit = pageAt(event.clientX, event.clientY)
    onLens(hit ? { page: hit.page, fx: hit.fx, fy: hit.fy, x: event.clientX, y: event.clientY, width: hit.w, height: hit.h } : null)
  }
  const dragged = useRef(false) // the last press was a drag, not a tap: its click does not turn a page
  const onClick = (event: React.MouseEvent) => {
    if (dragged.current) { dragged.current = false; return }
    const hit = pageAt(event.clientX, event.clientY)
    if (!hit) return
    const outer = columns === 2 ? (hit.onLeft ? hit.fx < EDGE : hit.fx > 1 - EDGE) : hit.fx > 1 - EDGE || hit.fx < EDGE
    if (!outer) return
    go(columns === 2 ? (hit.onLeft ? -1 : 1) : hit.fx < 0.5 ? -1 : 1)
  }

  // touch: the leaf follows the finger, at most one leaf per swipe, and lands on a whole spread when the finger lifts
  const drag = useRef<{ id: number; x: number; y: number; t: number; from: number; on: boolean } | null>(null)
  const onDown = (event: React.PointerEvent) => {
    if (!touch || zoomed || drag.current) { if (drag.current && drag.current.id !== event.pointerId) release(null); return }
    turning.current?.kill()
    dragged.current = false
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp, from: progress.current, on: false }
  }
  const onDrag = (event: React.PointerEvent) => {
    const d = drag.current
    const tl = timeline.current
    if (!d || d.id !== event.pointerId || !tl || !range) return
    const dx = event.clientX - d.x
    if (!d.on) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - d.y)) return
      d.on = true
      dragged.current = true
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer is already gone: the drag still works while it stays over the book */ }
    }
    const home = Math.round(d.from)
    const p = clamp(d.from - dx / (pw * DRAG), Math.max(0, home - 1), Math.min(range, home + 1))
    tl.progress(p / range)
  }
  /** The finger lifted (or the gesture was taken away, `event` null): settle on the nearest spread, or the next on a flick. */
  const release = (event: React.PointerEvent | null) => {
    const d = drag.current
    if (!d || (event && d.id !== event.pointerId)) return
    drag.current = null
    if (!d.on) return
    const home = Math.round(d.from)
    let to = Math.round(progress.current)
    if (event) {
      const speed = (event.clientX - d.x) / Math.max(1, event.timeStamp - d.t)
      if (Math.abs(speed) > FLICK) to = home + (speed < 0 ? 1 : -1)
    }
    turnTo(clamp(to, home - 1, home + 1))
  }

  return (
    <>
      <div className="sb-stage" aria-hidden={false}>
        <div ref={book} className="sb-book" style={{ left: columns === 2 ? area.width / 2 : (area.width - pw) / 2, top: (area.height - ph) / 2, width: pw, height: ph }}>
          {leaves.map((leaf, i) => {
            const near = Math.abs(i - center) <= NEAR || Math.abs(i + 1 - center) <= NEAR
            return (
              <div key={i} ref={(node) => { leafEls.current[i] = node }} className="sb-leaf">
                <Face side="front" n={leaf.front} near={near} lite={lite} catalog={catalog} text={text} textFailed={textFailed} marks={marks} onReady={onReady} />
                <Face side="back" n={leaf.back} near={near} lite={lite} catalog={catalog} text={text} textFailed={textFailed} marks={marks} onReady={onReady} />
              </div>
            )
          })}
        </div>
      </div>
      {touch ? (
        <div ref={scroller} className="sb-touch" data-zoomed={zoomed || undefined} tabIndex={0} role="group" aria-label="Desliza hacia los lados para pasar las hojas del catálogo"
          onPointerDown={onDown} onPointerMove={onDrag} onPointerUp={release} onPointerCancel={() => release(null)} onClick={onClick} />
      ) : (
        <div ref={scroller} className="sb-scroll" data-lenis-prevent tabIndex={0} role="group" aria-label="Desplázate para pasar las hojas del catálogo"
          data-lens={lens || undefined} onPointerMove={onMove} onPointerLeave={() => onLens(null)} onClick={onClick}>
          <div aria-hidden="true" style={{ height: range * step + area.height }} />
        </div>
      )}
      <button type="button" className="reader-arrow is-prev squircle" onClick={() => go(-1)} disabled={center <= 0} aria-label="Página anterior"><CaretLeft size={24} weight="bold" aria-hidden="true" /></button>
      <button type="button" className="reader-arrow is-next squircle" onClick={() => go(1)} disabled={center >= range} aria-label="Página siguiente"><CaretRight size={24} weight="bold" aria-hidden="true" /></button>
    </>
  )
}
