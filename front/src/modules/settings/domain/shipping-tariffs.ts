// The delivery prices as the panel edits them, one department at a time: each one pays its own price ("$10.000 + 15 %"),
// the general tariff, or has no deliveries. Saved, it is the same per-department rules the store always kept
// (shared/domain/shipping.ts).
import { departments } from "../../shared/domain/colombia"
import type { ShippingRules } from "../../shared/domain/shipping"

/** Amounts as typed: rate and freeFrom in pesos, percent with a comma or a dot ("" is none). */
export type PriceDraft = { rate: string; percent: string; freeFrom: string }
export type Mode = "own" | "general" | "closed"
/** A department as the panel edits it; its own price is kept while it is on the general tariff or closed, to come back to. */
export type DepartmentDraft = PriceDraft & { mode: Mode }
export type Draft = { general: PriceDraft; departments: Record<string, DepartmentDraft> }

const text = (n: number | null | undefined) => (n == null ? "" : String(n))
const percentText = (n: number | null | undefined) => (n == null || n === 0 ? "" : String(n).replace(".", ","))
export const nameOf = (code: string) => departments.find((d) => d.code === code)?.name ?? code
export const byName = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), "es")

/** The rules as the panel edits them. */
export function draftOf(rules: ShippingRules): Draft {
  const general = { rate: String(rules.generalRate), percent: percentText(rules.generalPercent), freeFrom: rules.generalFreeFrom == null ? "" : String(rules.generalFreeFrom) }
  const out: Record<string, DepartmentDraft> = {}
  for (const d of departments) {
    const own = rules.departments[d.code]
    // the panel shows each department with the price it pays: one on the general tariff simply has that price
    if (own && own.ships && own.rate != null) out[d.code] = { mode: "own", rate: String(own.rate), percent: percentText(own.percent), freeFrom: text(own.freeFrom) }
    else out[d.code] = { ...general, mode: own && !own.ships ? "closed" : "own" }
  }
  return { general, departments: out }
}

/** The price a department pays as typed, or null when the store does not deliver there. */
export function priceOf(draft: Draft, code: string): PriceDraft | null {
  const d = draft.departments[code]
  if (!d || d.mode === "closed") return null
  return d.mode === "general" ? draft.general : d
}

/**
 * Changes one department, or several at once (those that pay one price, edited together). A department's own price
 * stays in the draft while it is on the general tariff or closed, so going back to "own" brings back what it had (one
 * that never had a price of its own starts from the general tariff, see draftOf).
 */
export function changeDepartments(draft: Draft, codes: string[], patch: Partial<DepartmentDraft>): Draft {
  const next = { ...draft.departments }
  for (const code of codes) next[code] = { ...next[code], ...patch }
  return { ...draft, departments: next }
}

/** The departments that pay exactly what `code` pays (the same price, or also without deliveries). */
export function samePrice(draft: Draft, code: string): string[] {
  const key = keyOf(draft, code)
  return departments.map((d) => d.code).filter((c) => c !== code && keyOf(draft, c) === key).sort(byName)
}
export const generalCodes = (draft: Draft) => departments.map((d) => d.code).filter((c) => draft.departments[c]?.mode === "general").sort(byName)
export const closedCodes = (draft: Draft) => departments.map((d) => d.code).filter((c) => draft.departments[c]?.mode === "closed")

/** One key per price, so departments that pay the same share a color on the map. */
export function keyOf(draft: Draft, code: string): string {
  const p = priceOf(draft, code)
  return p ? `${amountOf(p.rate)}|${percentOf(p.percent)}|${amountOf(p.freeFrom) ?? ""}` : "closed"
}
/** The prices in use, cheapest first: their order gives each one its color. */
export function priceKeys(draft: Draft): string[] {
  const keys = Array.from(new Set(departments.map((d) => keyOf(draft, d.code)).filter((k) => k !== "closed")))
  const n = (k: string, i: number) => Number(k.split("|")[i]) || 0
  return keys.sort((a, b) => n(a, 0) - n(b, 0) || n(a, 1) - n(b, 1) || n(a, 2) - n(b, 2))
}

/** A pesos amount as typed, or null when empty; NaN when it is not one. */
export function amountOf(value: string): number | null {
  const clean = value.trim()
  if (clean === "") return null
  return /^\d{1,9}$/.test(clean) && Number(clean) <= 100_000_000 ? Number(clean) : NaN
}
/** A percent as typed ("15", "12,5"): 0 when empty, NaN when it is not one from 0 to 100 with up to two decimals. */
export function percentOf(value: string): number | null {
  const clean = value.trim().replace(",", ".")
  if (clean === "") return 0
  return /^\d{1,3}(\.\d{1,2})?$/.test(clean) && Number(clean) <= 100 ? Number(clean) : NaN
}

/** What is wrong with a price as typed, or null. */
export function priceProblem(p: PriceDraft, label: string): string | null {
  const rate = amountOf(p.rate)
  if (rate == null || Number.isNaN(rate)) return `${label}: escribe el valor fijo en pesos, solo con números (0 si no tiene)`
  if (Number.isNaN(percentOf(p.percent))) return `${label}: el porcentaje va de 0 a 100, por ejemplo 15 o 12,5`
  if (Number.isNaN(amountOf(p.freeFrom))) return `${label}: escribe el valor del envío gratis en pesos, solo con números`
  return null
}

/** The first problem, and where it is, or null when the draft can be saved. */
export function draftProblem(draft: Draft): { text: string; code: string | "general" } | null {
  const general = priceProblem(draft.general, "Tarifa general")
  if (general) return { text: general, code: "general" }
  for (const d of departments) {
    const row = draft.departments[d.code]
    const problem = row.mode === "own" ? priceProblem(row, d.name) : null
    if (problem) return { text: problem, code: d.code }
  }
  if (closedCodes(draft).length === departments.length) return { text: "Deja al menos un departamento con envío", code: "general" }
  return null
}

/** The draft back to the rules the store keeps. */
export function rulesOf(draft: Draft, base: Pick<ShippingRules, "pickup" | "minimumOrder">): ShippingRules {
  const out: ShippingRules["departments"] = {}
  for (const [code, d] of Object.entries(draft.departments)) {
    if (d.mode === "own") out[code] = { rate: amountOf(d.rate) ?? 0, percent: percentOf(d.percent) ?? 0, freeFrom: amountOf(d.freeFrom), ships: true }
    else if (d.mode === "closed") out[code] = { rate: null, percent: null, freeFrom: null, ships: false }
  }
  return { generalRate: amountOf(draft.general.rate) ?? 0, generalPercent: percentOf(draft.general.percent) ?? 0, generalFreeFrom: amountOf(draft.general.freeFrom), departments: out, ...base }
}

/** The same rules however they were typed or ordered, to tell whether anything changed. */
export function sameRules(a: ShippingRules, b: ShippingRules): boolean {
  // what each department ends up paying, whether by a price of its own or the general tariff
  const norm = (r: ShippingRules) => JSON.stringify(departments.map((d) => {
    const x = r.departments[d.code]
    if (x && !x.ships) return "closed"
    return x && x.rate != null ? [x.rate, x.percent ?? 0, x.freeFrom] : [r.generalRate, r.generalPercent ?? 0, r.generalFreeFrom]
  }))
  return norm(a) === norm(b)
}

/**
 * Twenty colors that tell apart at a glance: ten clearly different hues (red, orange, yellow, lime, green, turquoise,
 * blue, violet, pink and sand), each in a light and a deep version, so two colors differ in hue or clearly in
 * brightness. The light ones come first: a store with few prices only uses those.
 */
export const PALETTE = [
  "#ff5a5a", "#ffa040", "#ffe14a", "#b6f05a", "#3ddc84", "#3fe0e0", "#5aa0ff", "#b07cff", "#ff6fd0", "#e6d3b3",
  "#b3262e", "#b35c00", "#9c8a00", "#5a8c1a", "#1a7a4a", "#0f7f8a", "#2747c4", "#6a2fc4", "#a8237a", "#8a5a3a",
]
export const CLOSED_COLOR = "#3a3f4b"

/** A color in OKLab, where distances match how different colors look. */
function oklab(hex: string): [number, number, number] {
  const lin = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  const [r, g, b] = lin
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const LAB = new Map(PALETTE.map((c) => [c, oklab(c)]))
const distance = (a: string, b: string) => { const x = LAB.get(a)!, y = LAB.get(b)!; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) }

/**
 * A color for each price in use. Departments that pay the same share a color and different prices never do. Colors
 * are then swapped around until departments that touch and pay differently have colors as far apart as possible: first
 * the closest pair of neighbours is pushed apart, then all of them. `neighbors` is which departments share a border.
 */
export function priceColors(draft: Draft, neighbors: Record<string, string[]>): Map<string, string> {
  const keys = priceKeys(draft)
  const index = new Map(keys.map((k, i) => [k, i]))
  const pairs = new Set<string>()
  for (const d of departments) {
    const k = keyOf(draft, d.code)
    if (k === "closed") continue
    for (const n of neighbors[d.code] ?? []) {
      const m = keyOf(draft, n)
      if (m === "closed" || m === k) continue
      const [a, b] = [index.get(k)!, index.get(m)!].sort((x, y) => x - y)
      pairs.add(`${a}|${b}`)
    }
  }
  const edges = Array.from(pairs).map((p) => p.split("|").map(Number))
  // more prices than colors: the extra ones repeat the palette (twenty is far more than a store uses)
  const pool = keys.length <= PALETTE.length ? PALETTE : keys.map((_, i) => PALETTE[i % PALETTE.length])
  const pick = keys.map((_, i) => pool[i])
  const score = (colors: string[]) => {
    let min = Infinity, sum = 0
    for (const [a, b] of edges) { const dd = distance(colors[a], colors[b]); min = Math.min(min, dd); sum += dd }
    return [edges.length ? min : 0, sum]
  }
  const better = (x: number[], y: number[]) => x[0] > y[0] + 1e-9 || (Math.abs(x[0] - y[0]) <= 1e-9 && x[1] > y[1] + 1e-9)
  // swap two prices' colors, or a price's color for an unused one, while that improves the score
  let best = score(pick)
  for (let improved = true, rounds = 0; improved && rounds < 30; rounds++) {
    improved = false
    for (let i = 0; i < pick.length; i++) {
      const options = [...pick.map((_, j) => j).filter((j) => j > i), ...pool.filter((c) => !pick.includes(c))]
      for (const o of options) {
        const next = pick.slice()
        if (typeof o === "number") [next[i], next[o]] = [next[o], next[i]]; else next[i] = o
        const s = score(next)
        if (better(s, best)) { pick.splice(0, pick.length, ...next); best = s; improved = true }
      }
    }
  }
  return new Map(keys.map((k, i) => [k, pick[i]]))
}
