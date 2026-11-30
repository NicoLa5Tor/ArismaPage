"use client"

import { useState } from "react"
import { MagnifyingGlassMinus, MagnifyingGlassPlus } from "@phosphor-icons/react"

/** How much the pages can be enlarged, as multiples of their normal width. */
const STEPS = [1, 1.4, 1.9, 2.6] as const
const BAR = 64 // the reader's bar on top, plus a little air

/**
 * Two buttons to enlarge or shrink the pages. The column of pages (`#listId`) gets wider and scrolls sideways inside its
 * box; the page being read stays where it was on screen, so zooming never loses the place.
 */
export function ZoomControls({ listId }: { listId: string }) {
  const [step, setStep] = useState(0)

  function zoom(next: number) {
    const list = document.getElementById(listId)
    const box = list?.parentElement
    if (!list || !box) return
    // the page under the bar, and how far into it the reader is
    const pages = Array.from(list.children) as HTMLElement[]
    const page = pages.find((node) => node.getBoundingClientRect().bottom > BAR) ?? pages[0]
    const rect = page?.getBoundingClientRect()
    // a page that starts below the bar keeps its distance from it; one already scrolled into keeps how far in it was
    const into = rect && rect.top < BAR && rect.height ? (BAR - rect.top) / rect.height : 0
    const below = rect && rect.top >= BAR ? rect.top - BAR : 0
    const across = box.scrollWidth > box.clientWidth ? (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth : 0.5

    list.style.setProperty("--zoom", String(STEPS[next]))
    setStep(next)
    requestAnimationFrame(() => {
      if (page) {
        const now = page.getBoundingClientRect()
        window.scrollTo({ top: window.scrollY + now.top + into * now.height - BAR - below })
      }
      box.scrollLeft = Math.max(0, across * box.scrollWidth - box.clientWidth / 2)
    })
  }

  return (
    <div className="reader-zoom" role="group" aria-label="Tamaño de las páginas">
      <button type="button" aria-label="Alejar" disabled={step === 0} onClick={() => zoom(step - 1)}><MagnifyingGlassMinus size={22} weight="bold" aria-hidden="true" /></button>
      <output aria-live="polite">{Math.round(STEPS[step] * 100)}%</output>
      <button type="button" aria-label="Acercar" disabled={step === STEPS.length - 1} onClick={() => zoom(step + 1)}><MagnifyingGlassPlus size={22} weight="bold" aria-hidden="true" /></button>
    </div>
  )
}
