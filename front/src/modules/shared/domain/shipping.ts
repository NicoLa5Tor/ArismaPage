// Delivery rules by department, as the store keeps them (settings "shipping"). Mirrors back/.../settings/domain/Shipping.java.
// What the browser works out here is only for showing prices ahead: the order's total is always the store's quote.
import { departmentName, departments } from "./colombia"

/**
 * A department's own price: a fixed amount plus a percent of the products' value without tax ("$10.000 + 15 %"), and
 * the order value, tax included, from which it is free. rate null: the department pays the general rate. ships false:
 * the store does not deliver there.
 */
export type DepartmentRate = { rate: number | null; percent?: number | null; freeFrom: number | null; ships: boolean }
/** Pesos; a department not in `departments` follows the general rate. Rules saved before percents existed have none. */
export type ShippingRules = { generalRate: number; generalPercent?: number; generalFreeFrom: number | null; departments: Record<string, DepartmentRate>; pickup: boolean; minimumOrder: number }
export const EMPTY_RULES: ShippingRules = { generalRate: 0, generalPercent: 0, generalFreeFrom: null, departments: {}, pickup: false, minimumOrder: 0 }

/** What delivery to one department costs for an order, as the store will charge it; rate and percent are its two parts. */
export type ShippingQuote = { state: string; name: string; ships: boolean; cost: number | null; rate?: number | null; percent?: number | null; freeFrom: number | null; missingForFree: number | null }

/** A price as the panel and the store write it: { rate: 10000, percent: 15 }. */
export type Price = { rate: number; percent: number; freeFrom: number | null }

/** The rule a department follows: its own, or the general one. */
export function ruleFor(rules: ShippingRules, state: string): Price & { ships: boolean; own: boolean } {
  const own = rules.departments?.[state]
  if (own && own.rate != null) return { rate: own.rate, percent: own.percent ?? 0, freeFrom: own.freeFrom, ships: own.ships, own: true }
  return { rate: rules.generalRate, percent: rules.generalPercent ?? 0, freeFrom: rules.generalFreeFrom, ships: own ? own.ships : true, own: false }
}

/** What a price charges for products worth `net` without tax, rounded to the peso as the store does. */
export const costOf = (price: Pick<Price, "rate" | "percent">, net: number) => price.rate + (price.percent ? Math.round((Math.max(0, net) * price.percent) / 100 + 1e-9) : 0)

/** Delivery to `state` for products the shopper pays `goods` for (tax included) and worth `net` without tax. */
export function shippingFor(rules: ShippingRules, state: string, goods: number, net: number): ShippingQuote {
  const name = departmentName(state)
  if (!departments.some((d) => d.code === state)) return { state, name, ships: false, cost: null, freeFrom: null, missingForFree: null }
  const rule = ruleFor(rules, state)
  if (!rule.ships) return { state, name, ships: false, cost: null, freeFrom: null, missingForFree: null }
  const free = rule.freeFrom != null && goods >= rule.freeFrom
  return { state, name, ships: true, cost: free ? 0 : costOf(rule, net), rate: rule.rate, percent: rule.percent, freeFrom: rule.freeFrom, missingForFree: rule.freeFrom == null || free ? null : rule.freeFrom - goods }
}

/**
 * What the rules look like across the country: the cheapest and dearest fixed part among departments the store
 * delivers to, whether any takes a percent, the lowest "free from" and the departments that offer it.
 */
export function shippingRange(rules: ShippingRules): { min: number; max: number; percent: boolean; freeFrom: number | null; freeIn: string[]; closed: string[] } {
  let min = Infinity, max = 0, percent = false, freeFrom: number | null = null
  const closed: string[] = [], free: { name: string; from: number }[] = []
  for (const d of departments) {
    const rule = ruleFor(rules, d.code)
    if (!rule.ships) { closed.push(d.name); continue }
    min = Math.min(min, rule.rate); max = Math.max(max, rule.rate)
    if (rule.percent > 0) percent = true
    if (rule.freeFrom != null) { free.push({ name: d.name, from: rule.freeFrom }); freeFrom = freeFrom == null ? rule.freeFrom : Math.min(freeFrom, rule.freeFrom) }
  }
  return { min: Number.isFinite(min) ? min : 0, max, percent, freeFrom, freeIn: free.filter((f) => f.from === freeFrom).map((f) => f.name), closed }
}

const pesos = (value: number) => `$${Math.round(value).toLocaleString("es-CO")}`
/** "15 %", "12,5 %". */
export const percentText = (value: number) => `${value.toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`
/** "$10.000 + 15 %", "15 %", "$12.000": a price in a few characters. */
export function priceText(price: Pick<Price, "rate" | "percent">): string {
  if (!price.percent) return pesos(price.rate)
  return price.rate ? `${pesos(price.rate)} + ${percentText(price.percent)}` : percentText(price.percent)
}
/** "en Bogotá, D. C." when free delivery is only in a few departments; "" when it is in most of them. */
const where = (names: string[]) => (names.length === 0 || names.length > 3 ? "" : ` en ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`}`)

/** How delivery works, in one sentence, from the store's real rules: never a promise the checkout does not keep. */
export function shippingSentence(rules: ShippingRules): string {
  const r = shippingRange(rules)
  const reach = r.closed.length === 0 ? "Despachamos a todo el país." : "Despachamos a casi todo el país."
  const price = r.percent ? "El envío depende de tu departamento y del valor de tu compra"
    : r.min === r.max ? `El envío cuesta ${pesos(r.min)}` : `El envío cuesta entre ${pesos(r.min)} y ${pesos(r.max)} según tu departamento`
  const free = r.freeFrom != null ? `, y es gratis${where(r.freeIn)} en compras desde ${pesos(r.freeFrom)}` : ""
  return `${reach} ${price}${free}.`
}
/** Short version for a badge. */
export function shippingBadge(rules: ShippingRules): string {
  const r = shippingRange(rules)
  if (r.freeFrom != null) return `Envío gratis${where(r.freeIn)} desde ${pesos(r.freeFrom)}`
  return r.closed.length === 0 ? "Envíos a toda Colombia" : "Envíos a casi toda Colombia"
}
/** "desde $9.000" for a product page; empty when the price depends on the order or the store charges nothing anywhere. */
export function shippingFrom(rules: ShippingRules): string {
  const r = shippingRange(rules)
  if (r.percent) return ""
  return r.max === 0 ? "" : r.min === r.max ? pesos(r.min) : `desde ${pesos(r.min)}`
}
