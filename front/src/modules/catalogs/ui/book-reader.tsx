"use client"

import Link from "next/link"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Article, ArrowLeft, ArrowsIn, ArrowsOut, BookOpenText, Check, DotsThreeVertical, DownloadSimple, GridFour, LinkSimple, MagnifyingGlass, MagnifyingGlassMinus, MagnifyingGlassPlus, X } from "@phosphor-icons/react"
import type { CatalogTextSource } from "../application/catalog-text"
import { type Catalog, megabytes, pageSrc } from "../domain/catalog"
import { READ_STEPS, readingWidth, type ReaderMode } from "../domain/layout"
import { describeSpread, type Spread } from "../domain/spreads"
import { type CatalogText, termsOf } from "../domain/text"
import { CatalogSearch } from "./catalog-search"
import { landFlight } from "./flight"
import { createLensStore, type LensHit, Magnifier } from "./magnifier"
import { bookFits, savedMode, savedStep, saveMode, saveStep } from "./reader-mode"
import { QuoteCta } from "./quote-cta"
import { ReadingView } from "./reading-view"
import { ScrollBook } from "./scroll-book"

/** Size of the area the catalog lives in, followed with a ResizeObserver. */
function useArea() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    // on a phone the address bar comes and goes, changing the height a little: that is not worth laying the book out again
    const touch = window.matchMedia("(pointer: coarse)").matches
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }
      setSize((last) => (touch && last.width === next.width && last.height > 0 && Math.abs(last.height - next.height) < 120 ? last : next))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * The reader, filling the window. Two ways to read the same pages, which are HTML (a text-free background with the real
 * text on top): `book`, a 3D book whose pages turn as you scroll, and `read`, the pages one under another at a size where
 * the text is comfortable. Both share the search, the page list, the link to a page and an optional round lens. The
 * address follows the page (`?p=`).
 */
export function BookReader({ catalog, initialPage, source }: { catalog: Catalog; initialPage: number; source: CatalogTextSource }) {
  const [areaRef, area] = useArea()
  const root = useRef<HTMLElement>(null)
  const [lensStore] = useState(createLensStore)
  const [page, setPage] = useState(initialPage)
  const [chosen, setModeState] = useState<ReaderMode>("book")
  // on a phone the book does not fit: the pages are read one under another, and there is nothing to switch
  const bookOk = area.width === 0 || bookFits(area.width)
  const mode: ReaderMode = bookOk ? chosen : "read"
  const [zoomStep, setZoomStep] = useState(0)
  const [target, setTarget] = useState<{ page: number; at: number } | null>(null)
  const [spread, setSpread] = useState<Spread>({ left: null, right: initialPage })
  const [lens, setLens] = useState(false)
  const [lensPower, setLensPower] = useState(0.35) // 0 to 1: how big the lens is and how much it enlarges
  const [toast, setToast] = useState(false)
  const [text, setText] = useState<CatalogText | null>(null)
  const [textFailed, setTextFailed] = useState(false)
  const [query, setQuery] = useState("")
  const [thumbs, setThumbs] = useState(false)
  const [more, setMore] = useState(false)
  const [copied, setCopied] = useState(false)
  const [jump, setJump] = useState("")
  const [fullscreen, setFullscreen] = useState(false)
  const marks = useMemo(() => termsOf(query).filter((term) => term.length >= 2), [query])

  // what the visitor chose last time (read on the client: the server cannot know it)
  // before the first paint, so the reader never shows one mode and then switches to the other
  useLayoutEffect(() => { setModeState(savedMode()); setZoomStep(savedStep()) }, [])
  const setMode = (next: ReaderMode) => { setModeState(next); saveMode(next); lensStore.set(null) }
  const changeStep = (delta: number) => setZoomStep((value) => { const next = Math.min(Math.max(value + delta, 0), READ_STEPS.length - 1); saveStep(next); return next })
  const toggleLens = () => {
    if (lens) { lensStore.set(null); setToast(false) } else setToast(true)
    setLens(!lens)
  }
  // wheel up enlarges the lens, wheel down shrinks it
  const onLensWheel = useCallback((deltaY: number) => setLensPower((value) => Math.min(Math.max(value - deltaY * 0.0012, 0), 1)), [])

  useEffect(() => {
    let live = true
    void source.text(catalog.slug).then((found) => { if (live) { setText(found); setTextFailed(found === null) } })
    return () => { live = false }
  }, [source, catalog.slug])

  useEffect(() => {
    const url = new URL(window.location.href)
    if (page > 1) url.searchParams.set("p", String(page)); else url.searchParams.delete("p")
    window.history.replaceState(window.history.state, "", url)
  }, [page])

  // coming from the shelf, the cover that flew here goes away once the book drew its own (or after a moment if it cannot)
  useEffect(() => {
    const timer = window.setTimeout(landFlight, 2500)
    return () => window.clearTimeout(timer)
  }, [])

  // the reader takes the whole window: the page behind does not scroll
  useEffect(() => {
    const html = document.documentElement
    const before = html.style.overflow
    html.style.overflow = "hidden"
    return () => { html.style.overflow = before }
  }, [])

  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === root.current)
    document.addEventListener("fullscreenchange", change)
    return () => document.removeEventListener("fullscreenchange", change)
  }, [])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement
      if (el.closest("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === "l") toggleLens()
      else if (event.key === "Escape") { setLens(false); setToast(false); lensStore.set(null); setMore(false) }
      else if (mode === "read" && (event.key === "+" || event.key === "=")) changeStep(1)
      else if (mode === "read" && event.key === "-") changeStep(-1)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [mode, lens, lensStore])

  // the notice of the lens goes away by itself
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(false), 10_000)
    return () => window.clearTimeout(timer)
  }, [toast])

  // the menu of the rest of the tools closes when something else is touched
  useEffect(() => {
    if (!more) return
    const outside = (event: PointerEvent) => { if (!(event.target as HTMLElement).closest(".reader-more")) setMore(false) }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [more])

  const goTo = (value: number) => {
    const clamped = Math.min(Math.max(Math.round(value), 1), catalog.pages)
    setPage(clamped)
    setTarget({ page: clamped, at: Date.now() })
  }
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void root.current?.requestFullscreen?.()
  }
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the address bar already has it */ }
  }
  const submitJump = (event: React.FormEvent) => {
    event.preventDefault()
    const value = Number.parseInt(jump, 10)
    if (Number.isFinite(value)) goTo(value)
    setJump("")
  }
  const feed = (hit: LensHit | null) => lensStore.set(hit)

  // the tools that are not needed all the time: in the bar when there is room, in a menu when there is not
  const extras = (
    <>
      <button type="button" onClick={copyLink}>{copied ? <Check size={20} weight="bold" aria-hidden="true" /> : <LinkSimple size={20} weight="bold" aria-hidden="true" />}<span>{copied ? "Enlace copiado" : "Copiar enlace"}</span></button>
      <button type="button" onClick={toggleFullscreen} aria-pressed={fullscreen}>{fullscreen ? <ArrowsIn size={20} weight="bold" aria-hidden="true" /> : <ArrowsOut size={20} weight="bold" aria-hidden="true" />}<span>Pantalla completa</span></button>
      {catalog.pdfUrl && <a href={catalog.pdfUrl} target="_blank" rel="noopener noreferrer" className="reader-download" aria-label={`Descargar el PDF, ${megabytes(catalog.pdfBytes)}`}><DownloadSimple size={20} weight="bold" aria-hidden="true" /><span>Descargar PDF</span></a>}
      <span className="reader-quote"><QuoteCta catalog={catalog.title}>Cotizar</QuoteCta></span>
    </>
  )

  return (
    <section ref={root} className="reader" aria-label={`Catálogo ${catalog.title}`} data-fullscreen={fullscreen || undefined}>
      <header className="reader-top">
        <Link href="/catalogos" className="reader-back" aria-label="Volver a los catálogos"><ArrowLeft size={18} weight="bold" aria-hidden="true" /><span>Catálogos</span></Link>
        <h1 className="reader-title">{catalog.title}</h1>
        <CatalogSearch source={source} slug={catalog.slug} query={query} onQuery={setQuery} onPick={goTo} />
        <div className="reader-bar" role="toolbar" aria-label="Herramientas del lector">
          <span className="reader-count" aria-hidden="true">{page} / {catalog.pages}</span>
          <button type="button" onClick={() => setThumbs((value) => !value)} aria-pressed={thumbs} aria-label="Miniaturas y número de página"><GridFour size={20} weight="bold" aria-hidden="true" /><span>Páginas</span></button>
          {bookOk && (
            <button type="button" className="reader-mode-toggle" onClick={() => setMode(mode === "read" ? "book" : "read")} aria-label={mode === "read" ? "Ver como libro que se hojea al desplazar" : "Ver como lectura continua"}>
              {mode === "read" ? <BookOpenText size={20} weight="bold" aria-hidden="true" /> : <Article size={20} weight="bold" aria-hidden="true" />}<span>{mode === "read" ? "Libro" : "Lectura"}</span>
            </button>
          )}
          <div className="reader-extras">{extras}</div>
          <div className="reader-more">
            <button type="button" onClick={() => setMore((value) => !value)} aria-expanded={more} aria-haspopup="true" aria-label="Más opciones"><DotsThreeVertical size={20} weight="bold" aria-hidden="true" /></button>
            {more && <div className="reader-more-panel squircle" onClick={() => setMore(false)}>{extras}</div>}
          </div>
        </div>
      </header>

      <div ref={areaRef} className="reader-area" data-mode={mode} data-lenis-prevent>
        {area.width > 0 && (mode === "read" ? (
          <ReadingView key={catalog.slug} catalog={catalog} text={text} textFailed={textFailed} marks={marks} width={readingWidth(area.width, READ_STEPS[zoomStep])} initialPage={page} target={target}
            lens={lens} onLens={feed} onLensWheel={onLensWheel} onPage={setPage} onReady={landFlight} />
        ) : (
          <ScrollBook key={catalog.slug} catalog={catalog} text={text} textFailed={textFailed} marks={marks} area={area} initialPage={page} target={target}
            lens={lens} onLens={feed} onLensWheel={onLensWheel} onPage={setPage} onSpread={setSpread} onReady={landFlight} />
        ))}
        {area.width === 0 ? null : mode === "read" ? (
          <div className="reader-zoom squircle" role="group" aria-label="Tamaño de las páginas">
            <button type="button" className="reader-lens-toggle" onClick={toggleLens} aria-pressed={lens} aria-label="Lupa: agranda solo un círculo bajo el mouse"><MagnifyingGlass size={22} weight="bold" aria-hidden="true" /></button>
            <button type="button" onClick={() => changeStep(-1)} disabled={zoomStep <= 0} aria-label="Reducir las páginas"><MagnifyingGlassMinus size={22} weight="bold" aria-hidden="true" /></button>
            <output aria-live="polite">{Math.round(READ_STEPS[zoomStep] * 100)}%</output>
            <button type="button" onClick={() => changeStep(1)} disabled={zoomStep >= READ_STEPS.length - 1} aria-label="Agrandar las páginas"><MagnifyingGlassPlus size={22} weight="bold" aria-hidden="true" /></button>
          </div>
        ) : (
          <div className="reader-zoom squircle" role="group" aria-label="Lupa y pantalla completa">
            <button type="button" className="reader-lens-toggle" onClick={toggleLens} aria-pressed={lens} aria-label="Lupa: agranda solo un círculo bajo el mouse"><MagnifyingGlass size={22} weight="bold" aria-hidden="true" /></button>
            <button type="button" onClick={toggleFullscreen} aria-pressed={fullscreen} aria-label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}>{fullscreen ? <ArrowsIn size={22} weight="bold" aria-hidden="true" /> : <ArrowsOut size={22} weight="bold" aria-hidden="true" />}</button>
          </div>
        )}
      </div>

      {lens && <Magnifier catalog={catalog} text={text} textFailed={textFailed} marks={marks} store={lensStore} scale={1.8 + lensPower * 4.2} size={Math.round(170 + lensPower * 190)} />}

      {toast && (
        <div className="order-toast squircle" role="status">
          <MagnifyingGlass size={24} weight="fill" aria-hidden="true" />
          <p className="catalog-toast-text">
            <strong>Lupa activada</strong>
            <span>Gira la rueda del mouse hacia arriba para agrandarla y hacia abajo para reducirla. Con la lupa activa la rueda no pasa las hojas: usa las flechas del teclado, o Esc para apagarla.</span>
          </p>
          <button type="button" onClick={() => setToast(false)} aria-label="Cerrar el aviso"><X size={16} weight="bold" aria-hidden="true" /></button>
        </div>
      )}

      <p className="sr-only" aria-live="polite">{describeSpread(spread, catalog.pages)}</p>

      {thumbs && (
        <div className="reader-pages" data-lenis-prevent>
          <form onSubmit={submitJump} className="reader-jump">
            <label htmlFor="reader-page">Ir a la página</label>
            <input id="reader-page" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={jump} onChange={(event) => setJump(event.target.value.replace(/\D/g, ""))} placeholder={String(page)} aria-describedby="reader-total" />
            <span id="reader-total">de {catalog.pages}</span>
          </form>
          <ol className="reader-thumbs" aria-label="Miniaturas de las páginas">
            {Array.from({ length: catalog.pages }, (_, at) => at + 1).map((number) => (
              <li key={number}>
                <button type="button" onClick={() => goTo(number)} aria-label={`Ir a la página ${number}`} aria-current={number === page ? "page" : undefined}>
                  <img src={pageSrc(catalog, number, "thumb")} alt="" loading="lazy" decoding="async" width={100} height={Math.round(100 * catalog.ratio)} />
                  <span>{number}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}
