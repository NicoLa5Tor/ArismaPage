"use client"

import { useSyncExternalStore } from "react"
import type { Catalog } from "../domain/catalog"
import type { CatalogText } from "../domain/text"
import { ReadPage } from "./reading-view"

/** Where the lens is: the page under the pointer, the point on it (0 to 1), the pointer on screen and the page's size on screen. */
export type LensHit = { page: number; fx: number; fy: number; x: number; y: number; width: number; height: number }

/**
 * Where the pointer feeds the lens. The reader and the pages only call `set`; only the lens listens, so moving the mouse
 * redraws the lens and nothing else. Listeners are told once per frame at most.
 */
export function createLensStore() {
  let hit: LensHit | null = null
  let frame = 0
  const listeners = new Set<() => void>()
  return {
    get: () => hit,
    set(value: LensHit | null) {
      hit = value
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; listeners.forEach((listener) => listener()) })
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
export type LensStore = ReturnType<typeof createLensStore>

type Props = {
  catalog: Catalog
  text: CatalogText | null
  textFailed: boolean
  marks: string[]
  store: LensStore
  scale?: number
  size?: number
}

const nothing = () => {}
const none = () => null

/**
 * A round lens that follows the mouse and enlarges only the circle under it. Inside is the same page as HTML (its text-free
 * background with the text on top), laid out bigger, so the small print is sharp. It never takes the pointer: the page
 * under it still scrolls, turns and can be selected.
 */
export function Magnifier({ catalog, text, textFailed, marks, store, scale = 2.6, size = 220 }: Props) {
  const hit = useSyncExternalStore(store.subscribe, store.get, none)
  if (!hit) return null
  const radius = size / 2
  const width = hit.width * scale
  const height = hit.height * scale
  return (
    <div className="lens" aria-hidden="true" style={{ width: size, height: size, transform: `translate3d(${hit.x - radius}px, ${hit.y - radius}px, 0)` }}>
      <div className="lens-page" style={{ width, height, transform: `translate3d(${radius - hit.fx * width}px, ${radius - hit.fy * height}px, 0)` }}>
        <ReadPage key={hit.page} catalog={catalog} n={hit.page} text={text} textFailed={textFailed} marks={marks} onReady={nothing} />
      </div>
    </div>
  )
}
