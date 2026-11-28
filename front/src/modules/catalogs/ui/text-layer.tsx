"use client"

import { useLayoutEffect, useMemo, useRef } from "react"
import { matchRanges, type TextLine } from "../domain/text"

type Props = {
  lines: TextLine[]
  /** Folded words to highlight. */
  marks?: string[]
  /** Draw the text itself. Off, the text is invisible (the page image shows it) but can still be found and selected. */
  visible?: boolean
  /** Let the pointer select the text. */
  selectable?: boolean
}

const REFERENCE = 1000 // width in px of the page the lines are measured on; the layer scales from there with container units
let canvas: CanvasRenderingContext2D | null = null

/** How much a line must be stretched sideways so the web font fills the width the original font did. */
function fit(line: TextLine, family: string) {
  canvas ??= document.createElement("canvas").getContext("2d")
  if (!canvas) return 1
  canvas.font = `${line.b ? 600 : 400} ${line.s * REFERENCE}px ${family}`
  const natural = canvas.measureText(line.t).width
  const target = line.w * REFERENCE
  return natural > 0 ? Math.min(Math.max(target / natural, 0.5), 1.5) : 1
}

function Marked({ text, marks }: { text: string; marks: string[] }) {
  const ranges = marks.length ? matchRanges(text, marks) : []
  if (!ranges.length) return <>{text}</>
  const out: React.ReactNode[] = []
  let at = 0
  ranges.forEach(([from, to], index) => {
    if (from > at) out.push(text.slice(at, from))
    out.push(<mark key={index}>{text.slice(from, to)}</mark>)
    at = to
  })
  if (at < text.length) out.push(text.slice(at))
  return <>{out}</>
}

/**
 * The text of a page as HTML, placed where the PDF had it. It sits over the page image, sized in container units so it
 * scales with the page and stays sharp at any zoom. Each line is stretched to the width the original had.
 */
export function TextLayer({ lines: all, marks = [], visible = false, selectable = false }: Props) {
  const root = useRef<HTMLDivElement>(null)
  // some PDFs draw a line twice (a shadow, a hidden copy): the same words in nearly the same place are shown once
  const lines = useMemo(() => {
    const kept: TextLine[] = []
    for (const line of all) if (!kept.some((other) => other.t === line.t && Math.abs(other.x - line.x) < 0.02 && Math.abs(other.y - line.y) < 0.02)) kept.push(line)
    return kept
  }, [all])
  const key = useMemo(() => lines.length + ":" + (lines[0]?.t ?? ""), [lines])

  useLayoutEffect(() => {
    const node = root.current
    if (!node) return
    let live = true
    const place = () => {
      if (!live) return
      const family = getComputedStyle(node).fontFamily
      node.querySelectorAll<HTMLElement>("[data-line]").forEach((span) => {
        const line = lines[Number(span.dataset.line)]
        if (!line) return
        const rotate = line.r ? `rotate(${line.r}deg) ` : ""
        span.style.transform = `${rotate}scaleX(${fit(line, family).toFixed(3)})`
      })
    }
    place()
    void document.fonts?.ready.then(place) // measured again once the web font is really there
    return () => { live = false }
  }, [key, lines])

  return (
    <div ref={root} className="text-layer" data-visible={visible || undefined} data-selectable={selectable || undefined}>
      {lines.map((line, index) => (
        <span key={index} data-line={index} style={{ left: `${line.x * 100}%`, top: `${line.y * 100}%`, fontSize: `${line.s * 100}cqw`, fontWeight: line.b ? 600 : 400, color: line.c ?? "#111" }}>
          <Marked text={line.t} marks={marks} />
        </span>
      ))}
    </div>
  )
}
