"use client"

import type { KeyboardEvent } from "react"
import { ISLANDS_BOX, MAP_VIEWBOX, departmentShapes } from "../domain/colombia-map"
import { CLOSED_COLOR } from "../domain/shipping-tariffs"

/**
 * Colombia by department, each painted with `fill(code)`. A department is picked with a click, a tap, or Enter on the
 * keyboard; `label(code)` is what a screen reader hears ("Antioquia, $10.000 + 15 %"). `dim(code)` fades the ones that
 * do not matter right now (another tariff is being looked at). San Andrés y Providencia sits in its own box.
 */
export function ColombiaMap({ fill, label, dim, selected = [], onPick, onHover }: {
  fill: (code: string) => string; label: (code: string) => string; dim?: (code: string) => boolean
  /** The departments marked: the one picked and, when a change applies to them too, those that pay the same. */
  selected?: string[]; onPick: (code: string) => void; onHover?: (code: string | null) => void
}) {
  const codes = Object.keys(departmentShapes)
  // the marked departments are drawn last so their outline is not hidden by their neighbours
  const order = [...codes.filter((c) => !selected.includes(c)), ...selected]
  const key = (code: string) => (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(code) } }
  return (
    <svg className="ship-map" viewBox={MAP_VIEWBOX} role="group" aria-label="Mapa de Colombia por departamento" onPointerLeave={() => onHover?.(null)}>
      <defs>
        <pattern id="ship-closed" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="14" height="14" fill={CLOSED_COLOR} /><line x1="0" y1="0" x2="0" y2="14" stroke="rgba(255,255,255,.28)" strokeWidth="5" />
        </pattern>
      </defs>
      <rect className="ship-map-islands" x={ISLANDS_BOX.x} y={ISLANDS_BOX.y} width={ISLANDS_BOX.width} height={ISLANDS_BOX.height} rx="12" />
      {order.map((code) => {
        const color = fill(code)
        return <path key={code} d={departmentShapes[code]} className="ship-map-dept" tabIndex={0} role="button"
          aria-label={label(code)} aria-pressed={selected.includes(code)}
          data-dim={dim?.(code) || undefined} data-selected={selected.includes(code) || undefined}
          fill={color === CLOSED_COLOR ? "url(#ship-closed)" : color}
          onClick={() => onPick(code)} onKeyDown={key(code)}
          onPointerEnter={() => onHover?.(code)} onFocus={() => onHover?.(code)} onBlur={() => onHover?.(null)} />
      })}
      {/* the islands are tiny: the whole box picks them */}
      <rect className="ship-map-islands-hit" x={ISLANDS_BOX.x} y={ISLANDS_BOX.y} width={ISLANDS_BOX.width} height={ISLANDS_BOX.height} rx="12" aria-hidden="true"
        onClick={() => onPick("CO-SAP")} onPointerEnter={() => onHover?.("CO-SAP")} />
    </svg>
  )
}
