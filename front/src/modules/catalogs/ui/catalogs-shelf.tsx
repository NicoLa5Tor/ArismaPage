"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import gsap from "gsap"
import { ArrowRight } from "@phosphor-icons/react"
import { type Catalog, catalogHref, megabytes, pageSrc } from "../domain/catalog"
import { takeOff } from "./flight"
import { savedMode } from "./reader-mode"

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * The catalogs as books standing on a shelf. The mouse resting on a book opens its cover a little and shows what it holds;
 * choosing one makes it leave the shelf and fly to the reader, which gives it the whole window. On a phone the shelf slides
 * sideways: a first tap picks a book and shows what it holds, a second tap opens it.
 */
export function CatalogsShelf({ catalogs, heading, subheading }: { catalogs: Catalog[]; heading: string; subheading: string }) {
  const router = useRouter()
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const info = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLParagraphElement>(null)
  const covers = useRef<(HTMLSpanElement | null)[]>([])
  const books = useRef<gsap.core.Timeline[]>([])
  const first = useRef(true)

  // one small timeline per book: the cover turns on its spine a little, and the pages show behind it
  useEffect(() => {
    const context = gsap.context(() => {
      books.current = catalogs.map((_, at) => {
        const book = root.current!.querySelector<HTMLElement>(`[data-book="${at}"]`)!
        const timeline = gsap.timeline({ paused: true, defaults: { duration: 0.6, ease: "power2.out" } })
        timeline.to(book.querySelector(".shelf-book-cover"), { x: -8, scaleX: 0.96, boxShadow: "0 0.75rem 2rem rgb(0 0 0 / 0.35)" }, 0)
        timeline.to(book.querySelector(".shelf-book-contact"), { scaleX: 1.15, opacity: 0.9 }, 0)
        timeline.to(book.querySelectorAll(".shelf-book-page"), { x: (index) => 3 - index * 3 }, 0)
        return timeline
      })
    }, root)
    return () => context.revert()
  }, [catalogs])

  // the book in front is the open one
  useEffect(() => {
    books.current.forEach((timeline, at) => { if (at === active) timeline.play(); else timeline.reverse() })
    if (reduced()) return
    if (first.current) { first.current = false; return }
    gsap.fromTo(info.current?.children ?? [], { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.07, ease: "power2.out", overwrite: true })
    gsap.fromTo(ghost.current, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: "power2.out", overwrite: true })
  }, [active])

  const open = (at: number) => {
    const catalog = catalogs[at]
    const cover = covers.current[at]
    const go = () => router.push(catalogHref(catalog.slug))
    if (!cover || reduced()) { go(); return }
    takeOff(cover, catalog.ratio, savedMode(), go)
  }

  const choose = (at: number) => {
    // without a mouse there is no hover: the first tap picks, the second opens
    const touch = window.matchMedia("(hover: none)").matches
    if (touch && at !== active) { setActive(at); return }
    open(at)
  }

  const current = catalogs[active]
  if (!current) return null
  return (
    <section ref={root} className="shelf" aria-labelledby="shelf-title">
      <header className="shelf-head">
        <h1 id="shelf-title">{heading}</h1>
        <p>{subheading}</p>
      </header>
      <p ref={ghost} className="shelf-ghost" aria-hidden="true">{current.short}</p>

      <div className="shelf-scroll" data-lenis-prevent>
        <ul className="shelf-books">
          {catalogs.map((catalog, at) => (
            <li key={catalog.slug}>
              <button type="button" className="shelf-book" data-book={at} data-active={at === active || undefined} style={{ aspectRatio: `1 / ${catalog.ratio}` }}
                aria-label={`${catalog.title}, ${catalog.pages} páginas. ${at === active ? "Abrir" : "Ver"}`}
                onPointerEnter={(event) => { if (event.pointerType === "mouse") setActive(at) }} onFocus={() => setActive(at)} onClick={() => choose(at)}>
                <span className="shelf-book-back" />
                <span className="shelf-book-inside" aria-hidden="true"><i className="shelf-book-page" /><i className="shelf-book-page" /><i className="shelf-book-page" /></span>
                <span ref={(node) => { covers.current[at] = node }} className="shelf-book-cover">
                  <img src={pageSrc(catalog, 1)} alt="" width={1000} height={Math.round(1000 * catalog.ratio)} loading={at < 4 ? "eager" : "lazy"} decoding="async" draggable={false} />
                </span>
                <span className="shelf-book-contact" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div ref={info} className="shelf-info" aria-live="polite">
        <div className="shelf-info-text">
          <h2>{current.title}</h2>
          <p><span className="shelf-meta">{current.pages} páginas · {megabytes(current.pdfBytes)}</span> {current.summary}</p>
        </div>
        <Link href={catalogHref(current.slug)} className="button-primary" onClick={(event) => { event.preventDefault(); open(active) }}>
          Leer este catálogo<ArrowRight size={20} weight="bold" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}
