"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { MagnifyingGlass, X } from "@phosphor-icons/react"
import type { CatalogTextSource } from "../application/catalog-text"
import { type SearchIndex, searchPages } from "../domain/text"

type Props = {
  source: CatalogTextSource
  slug: string
  query: string
  onQuery: (query: string) => void
  /** A result was chosen: go to its page. */
  onPick: (page: number) => void
}

/**
 * Search inside one catalog. The text of every page is fetched the first time the field is used, and the words are
 * looked up without caring about accents or capitals. Choosing a result goes to its page; the words stay highlighted on
 * the pages until the field is cleared.
 */
export function CatalogSearch({ source, slug, query, onQuery, onPick }: Props) {
  const [index, setIndex] = useState<SearchIndex | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const id = useId()

  const load = () => { if (!index && !failed) void source.search(slug).then((found) => (found ? setIndex(found) : setFailed(true))) }
  const hits = useMemo(() => (index ? searchPages(index.pages, query) : []), [index, query])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [open])

  const typed = query.trim().length >= 2
  return (
    <div ref={root} className="catalog-search">
      <label htmlFor={id} className="sr-only">Buscar en el catálogo</label>
      <MagnifyingGlass size={18} weight="bold" aria-hidden="true" className="catalog-search-icon" />
      <input id={id} type="search" autoComplete="off" placeholder="Buscar en el catálogo" value={query} role="combobox" aria-expanded={open && typed} aria-controls={`${id}-list`}
        onFocus={() => { load(); setOpen(true) }} onChange={(event) => { onQuery(event.target.value); setOpen(true) }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && hits[0]) { onPick(hits[0].page); setOpen(false) }
          if (event.key === "Escape") { setOpen(false); (event.target as HTMLElement).blur() }
          event.stopPropagation() // the reader's keys (arrows, +, z) must not fire while typing
        }} />
      {query && <button type="button" className="catalog-search-clear" aria-label="Borrar la búsqueda" onClick={() => { onQuery(""); setOpen(false) }}><X size={14} weight="bold" aria-hidden="true" /></button>}
      {open && typed && (
        <ul id={`${id}-list`} className="catalog-search-results squircle" role="listbox" data-lenis-prevent aria-label="Resultados">
          {failed && <li className="catalog-search-note">Este catálogo no tiene texto para buscar.</li>}
          {!failed && !index && <li className="catalog-search-note">Cargando el texto del catálogo…</li>}
          {index && hits.length === 0 && <li className="catalog-search-note">No hay páginas con «{query.trim()}».</li>}
          {hits.map((hit) => (
            <li key={hit.page} role="option" aria-selected="false">
              <button type="button" onClick={() => { onPick(hit.page); setOpen(false) }}>
                <strong>Página {hit.page}</strong>
                <span>{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
