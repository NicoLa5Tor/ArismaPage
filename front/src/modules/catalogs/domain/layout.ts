export type Rect = { left: number; top: number; width: number; height: number }

/** `read`: the pages one under another at a comfortable size, like a web page. `book`: a spread that turns, fitted to the window. */
export type ReaderMode = "read" | "book"

/** Height of the reader's top bar and the padding around its page area, in px (see catalogs.css). */
export const READER_BAR = 56
export const READER_PAD = 8
/** The area is wide enough to show two pages side by side (book mode). */
export const OPEN_FROM = 720

/** Reading mode: widest a page grows at the normal size, and the space between pages and above the first one. */
export const READ_MAX = 1000
export const READ_GAP = 16
/** How much the pages can be enlarged in reading mode, as multiples of the normal width. */
export const READ_STEPS = [1, 1.4, 1.9, 2.6] as const

/** Width of a page in reading mode for an area of this width and an enlargement step. */
// the margins of the column on both sides plus room for a scrollbar, so the page never makes the reader scroll sideways
export const readingWidth = (areaWidth: number, step: number) => Math.round(Math.min(areaWidth - READER_PAD * 4, READ_MAX) * step)

/**
 * Size of one page of the book in an area: both pages of the spread fit side by side (one page alone on a narrow area),
 * and the page is as tall as the area allows, with a small margin, so the catalog fills the window.
 */
export function bookPage(area: { width: number; height: number }, ratio: number) {
  const columns = area.width >= OPEN_FROM ? 2 : 1
  const width = Math.floor(Math.min((area.width / columns) * 0.98, (area.height * 0.97) / ratio))
  return { columns, width, height: Math.floor(width * ratio) }
}

/**
 * Where the cover lands in the reader of a window of this size, so the shelf can fly it there before the reader exists.
 * Reading mode puts the first page at the top, centred; book mode gives the book the whole area, as tall as it can be.
 */
export function coverRect(window: { width: number; height: number }, ratio: number, mode: ReaderMode = "book"): Rect {
  if (mode === "read") {
    const width = readingWidth(window.width, 1)
    return { left: Math.round((window.width - width) / 2), top: READER_BAR + READ_GAP, width, height: Math.round(width * ratio) }
  }
  const page = bookPage({ width: window.width, height: window.height - READER_BAR }, ratio)
  return { left: Math.round((window.width - page.width) / 2), top: READER_BAR + Math.round((window.height - READER_BAR - page.height) / 2), width: page.width, height: page.height }
}
