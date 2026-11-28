// Delivery rules by department, as the store keeps them (settings "shipping"). Mirrors back/.../settings/domain/Shipping.java.
// What the browser works out here is only for showing prices ahead: the order's total is always the store's quote.
import { departmentName, departments } from "./colombia"

/** rate null: the department pays the general rate and its "free from". ships false: the store does not deliver there. */
export type DepartmentRate = { rate: number | null; freeFrom: number | null; ships: boolean }
/** Pesos with tax included; a department not in `departments` follows the general rate. */
export type ShippingRules = { generalRate: number; generalFreeFrom: number | null; departments: Record<string, DepartmentRate>; pickup: boolean; minimumOrder: number }
export const EMPTY_RULES: ShippingRules = { generalRate: 0, generalFreeFrom: null, departments: {}, pickup: false, minimumOrder: 0 }

/** What delivery to one department costs for an order worth `goods`, as the store will charge it. */
export type ShippingQuote = { state: string; name: string; ships: boolean; cost: number | null; freeFrom: number | null; missingForFree: number | null }

/** The rule a department follows: its own, or the general one. */
export function ruleFor(rules: ShippingRules, state: string): { rate: number; freeFrom: number | null; ships: boolean; own: boolean } {
  const own = rules.departments?.[state]
  if (own && own.rate != null) return { rate: own.rate, freeFrom: own.freeFrom, ships: own.ships, own: true }
  return { rate: rules.generalRate, freeFrom: rules.generalFreeFrom, ships: own ? own.ships : true, own: false }
}

export function shippingFor(rules: ShippingRules, state: string, goods: number): ShippingQuote {
  const name = departmentName(state)
  if (!departments.some((d) => d.code === state)) return { state, name, ships: false, cost: null, freeFrom: null, missingForFree: null }
  const rule = ruleFor(rules, state)
  if (!rule.ships) return { state, name, ships: false, cost: null, freeFrom: null, missingForFree: null }
  const free = rule.freeFrom != null && goods >= rule.freeFrom
  return { state, name, ships: true, cost: free ? 0 : rule.rate, freeFrom: rule.freeFrom, missingForFree: rule.freeFrom == null || free ? null : rule.freeFrom - goods }
}

/** The cheapest and dearest rate among departments the store delivers to, and the lowest "free from" any of them offers. */
export function shippingRange(rules: ShippingRules): { min: number; max: number; freeFrom: number | null; closed: string[] } {
  let min = Infinity, max = 0, freeFrom: number | null = null
  const closed: string[] = []
  for (const d of departments) {
    const rule = ruleFor(rules, d.code)
    if (!rule.ships) { closed.push(d.name); continue }
    min = Math.min(min, rule.rate); max = Math.max(max, rule.rate)
    if (rule.freeFrom != null) freeFrom = freeFrom == null ? rule.freeFrom : Math.min(freeFrom, rule.freeFrom)
  }
  return { min: Number.isFinite(min) ? min : 0, max, freeFrom, closed }
}

const pesos = (value: number) => `$${Math.round(value).toLocaleString("es-CO")}`

/** How delivery works, in one sentence, from the store's real rates: never a promise the checkout does not keep. */
export function shippingSentence(rules: ShippingRules): string {
  const r = shippingRange(rules)
  const price = r.min === r.max ? `El envío cuesta ${pesos(r.min)}` : `El envío cuesta entre ${pesos(r.min)} y ${pesos(r.max)} según tu departamento`
  const free = r.freeFrom != null ? ` y puede ser gratis en compras desde ${pesos(r.freeFrom)}` : ""
  const reach = r.closed.length === 0 ? "Despachamos a todo el país." : "Despachamos a casi todo el país."
  return `${reach} ${price}${free}.`
}
/** Short version for a badge. */
export function shippingBadge(rules: ShippingRules): string {
  const r = shippingRange(rules)
  if (r.freeFrom != null) return `Envío gratis desde ${pesos(r.freeFrom)}`
  return r.closed.length === 0 ? "Envíos a toda Colombia" : "Envíos a casi toda Colombia"
}
/** "desde $9.000" for a product page; empty when the store charges nothing anywhere. */
export function shippingFrom(rules: ShippingRules): string {
  const r = shippingRange(rules)
  return r.max === 0 ? "" : r.min === r.max ? pesos(r.min) : `desde ${pesos(r.min)}`
}
