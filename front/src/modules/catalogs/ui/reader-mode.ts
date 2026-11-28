import { OPEN_FROM, type ReaderMode } from "../domain/layout"

const MODE = "arisma.catalogs.mode"
const STEP = "arisma.catalogs.step"

/** A phone has no room for the book (one page at a time): it only reads, the pages one under another. */
export const bookFits = (width: number) => width >= OPEN_FROM

/** What the visitor chose last time. The browser may refuse storage (private window), so every access is guarded. */
export function savedMode(): ReaderMode {
  if (!bookFits(window.innerWidth)) return "read"
  try { return window.localStorage.getItem(MODE) === "read" ? "read" : "book" } catch { return "book" }
}
export function saveMode(mode: ReaderMode) {
  try { window.localStorage.setItem(MODE, mode) } catch { /* the choice only lasts for this visit */ }
}
export function savedStep(): number {
  try { return Math.min(Math.max(Number(window.localStorage.getItem(STEP)) || 0, 0), 3) } catch { return 0 }
}
export function saveStep(step: number) {
  try { window.localStorage.setItem(STEP, String(step)) } catch { /* the choice only lasts for this visit */ }
}
