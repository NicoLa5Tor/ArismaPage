"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { CircleNotch } from "@phosphor-icons/react"
import { type Catalog, pageSrc } from "../domain/catalog"
import type { CatalogText } from "../domain/text"
import type { LensHit } from "./magnifier"
import { ArismaLogo } from "../../storefront/ui/arisma-logo"
import { TextLayer } from "./text-layer"

type Props = {
  catalog: Catalog
  /** The text of the catalog once loaded; null while it loads or when there is none. */
  text: CatalogText | null
  /** The text failed to load: pages are shown as plain images instead. */
  textFailed: boolean
  marks: string[]
  /** Width of a page in px. */
  width: number
  /** Page to start on. */
  initialPage: number
  /** Ask to scroll to a page (`at` makes the same page ask again). */
  target: { page: number; at: number } | null
  /** The page in the middle of the window changed. */
  onPage: (page: number) => void
  /** The lens is on: the pointer feeds it with the page and the spot under it. */
  lens: boolean
  onLens: (hit: LensHit | null) => void
  /** The wheel turned while the lens is on: it is for the lens, not for scrolling. */
  onLensWheel: (deltaY: number) => void
  /** The first page on screen is drawn. */
  onReady: () => void
}

/** A page that is not there yet: a turning circle, so the visitor knows it is coming (or why it is not). */
function PageLoading({ failed = false }: { failed?: boolean }) {
  return (
    <span className="page-loading" role="status">
      {failed ? <span>No se pudo cargar esta página. Revisa tu conexión y vuelve a intentarlo.</span> : (
        <><CircleNotch className="page-loading-spin" size={32} weight="bold" aria-hidden="true" /><span className="sr-only">Cargando la página</span></>
      )}
    </span>
  )
}

/** One page of a catalog as HTML: its text-free background, with the text on top as real, selectable text. */
export function ReadPage({ catalog, n, text, textFailed, marks, onReady, lite = false }: { catalog: Catalog; n: number; text: CatalogText | null; textFailed: boolean; marks: string[]; onReady: () => void; lite?: boolean }) {
  const [loaded, setLoaded] = useState(false)
  const [shown, setShown] = useState<"loading" | "shown" | "failed">("loading")
  const lines = text ? text.pages[n - 1]?.lines ?? [] : null
  const logo = catalog.logos?.[String(n)]
  // light (the book on a phone): only the full page image, which already shows the text; no second image swapping in
  const html = !lite && lines !== null && !textFailed
  const ready = html && loaded
  return (
    <>
      {shown !== "shown" && <PageLoading failed={shown === "failed"} />}
      {/* the full page image holds the place until the background and the text are both there (or always, if there is no text) */}
      <img className="read-page-image" src={pageSrc(catalog, n, "read")} alt="" draggable={false} decoding="async"
        onLoad={() => { setShown("shown"); if (!html) onReady() }} onError={() => setShown("failed")} />
      {html && <img className="read-page-bg" data-ready={ready || undefined} src={pageSrc(catalog, n, "bg")} alt="" draggable={false} decoding="async" onLoad={() => { setLoaded(true); onReady() }} />}
      {ready && lines && <TextLayer lines={lines} marks={marks} visible selectable />}
      {/* light pages still show what the search found, as marks over the invisible text */}
      {lite && lines && marks.length > 0 && <TextLayer lines={lines} marks={marks} />}
      {logo && (
        // the logo of the store, upright in a white capsule on the red band, as the catalog shows it on page 3
        <span className="page-logo" style={{ left: `${logo.x * 100}%`, top: `${logo.y * 100}%`, width: `${logo.w * 100}%`, height: `${logo.h * 100}%` }}>
          <span className="page-logo-turn"><ArismaLogo /></span>
        </span>
      )}
    </>
  )
}

/**
 * Reading mode: every page of the catalog one under another, at a size where the text is comfortable, like a web page.
 * Only the pages near the window are drawn, so a catalog of a hundred pages stays light. The page in the middle of the
 * window is the current one (an IntersectionObserver, no scroll listener).
 */
export function ReadingView({ catalog, text, textFailed, marks, width, initialPage, target, lens, onLens, onLensWheel, onPage, onReady }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const pages = useRef<(HTMLElement | null)[]>([])
  const near = useRef(new Set<number>())
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(() => new Set([initialPage, initialPage + 1]))
  const ready = useRef(false)

  const said = () => { if (!ready.current) { ready.current = true; onReady() } }

  // the pages are placeholders of known height, so the place can be found before any image is there
  useLayoutEffect(() => {
    pages.current[initialPage - 1]?.scrollIntoView({ block: "start" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    if (target) pages.current[target.page - 1]?.scrollIntoView({ block: "start" })
  }, [target])

  // keep the width of the page when it is enlarged: the same page stays in view
  const current = useRef(initialPage)
  useLayoutEffect(() => { pages.current[current.current - 1]?.scrollIntoView({ block: "start" }) }, [width])

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const wide = new IntersectionObserver((entries) => {
      let changed = false
      for (const entry of entries) {
        const n = Number((entry.target as HTMLElement).dataset.n)
        if (entry.isIntersecting && !near.current.has(n)) { near.current.add(n); changed = true }
        else if (!entry.isIntersecting && near.current.delete(n)) changed = true
      }
      if (changed) setDrawn(new Set(near.current))
    }, { root, rootMargin: "150% 0px 150% 0px" })
    const middle = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const n = Number((entry.target as HTMLElement).dataset.n)
        current.current = n
        onPage(n)
      }
    }, { root, rootMargin: "-48% 0px -48% 0px" })
    pages.current.forEach((node) => { if (node) { wide.observe(node); middle.observe(node) } })
    return () => { wide.disconnect(); middle.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.pages])

  // with the lens on, the wheel grows or shrinks it instead of moving the pages
  useEffect(() => {
    const el = scroller.current
    if (!el || !lens) return
    const wheel = (event: WheelEvent) => { event.preventDefault(); onLensWheel(event.deltaY) }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => el.removeEventListener("wheel", wheel)
  }, [lens, onLensWheel])

  return (
    <div ref={scroller} className="read-scroll" data-lens={lens || undefined} data-lenis-prevent tabIndex={0} role="document" onPointerLeave={() => onLens(null)} onPointerMove={(event) => {
      if (!lens || event.pointerType !== "mouse") return
      const page = (event.target as HTMLElement).closest<HTMLElement>(".read-page")
      if (!page) { onLens(null); return }
      const box = page.getBoundingClientRect()
      onLens({ page: Number(page.dataset.n), fx: (event.clientX - box.left) / box.width, fy: (event.clientY - box.top) / box.height, x: event.clientX, y: event.clientY, width: box.width, height: box.height })
    }} aria-label={`Catálogo ${catalog.title}, lectura continua`}>
      <div className="read-column">
        {Array.from({ length: catalog.pages }, (_, at) => at + 1).map((n) => (
          <article key={n} ref={(node) => { pages.current[n - 1] = node }} data-n={n} className="read-page" aria-label={`Página ${n} de ${catalog.pages}`}
            style={{ width, aspectRatio: `1 / ${catalog.ratio}` }}>
            {drawn.has(n) ? <ReadPage catalog={catalog} n={n} text={text} textFailed={textFailed} marks={marks} onReady={said} /> : <PageLoading />}
          </article>
        ))}
      </div>
    </div>
  )
}
