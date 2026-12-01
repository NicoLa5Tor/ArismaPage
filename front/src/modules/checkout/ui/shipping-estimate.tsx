"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { CircleNotch, Gift, Truck, WarningCircle } from "@phosphor-icons/react"
import { usePort } from "../../shared/ui/ports"
import { useStoreProfile } from "../../shared/ui/store-profile"
import { departments } from "../../shared/domain/colombia"
import type { CartRequest, CheckoutPort } from "../application/checkout-port"
import { type Quote, money } from "../domain/checkout"
import { useShippingState } from "./use-shipping-state"

const sorted = departments.slice().sort((a, b) => a.name.localeCompare(b.name, "es"))

/**
 * What delivery costs to the shopper's department for these products, as the store prices it (never worked out in the
 * browser): on the product page for that product alone, in the cart drawer for the whole cart. The department is the
 * one chosen last anywhere in the store, and can be changed right here.
 */
export function ShippingEstimate({ lines, coupon = "", variant }: { lines: CartRequest; coupon?: string; variant: "product" | "drawer" }) {
  const port = usePort<CheckoutPort>("checkout")
  const profile = useStoreProfile()
  const [state, setState] = useShippingState()
  const [quote, setQuote] = useState<Quote | null>(null)
  const [checking, setChecking] = useState(false), [failed, setFailed] = useState(false)
  const key = lines.map((l) => `${l.productId}:${l.quantity}`).join(",")
  // asked again only when the products or their quantities change, not on every render
  const request: CartRequest = useMemo(() => (key ? key.split(",").map((pair) => { const [productId, quantity] = pair.split(":"); return { productId, quantity: Number(quantity) } }) : []), [key])

  useEffect(() => {
    if (!state || request.length === 0) { queueMicrotask(() => setQuote(null)); return }
    let active = true
    queueMicrotask(() => setChecking(true))
    const timer = window.setTimeout(() => {
      port.quote(request, "home", state, coupon || undefined)
        .then((found) => { if (active) { setQuote(found); setFailed(false) } })
        .catch(() => { if (active) setFailed(true) })
        .finally(() => { if (active) setChecking(false) })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [port, request, state, coupon])

  const ship = quote?.shipping ?? null
  const cost = quote?.freeShippingCoupon ? 0 : quote?.cart.shipping ?? null
  const id = `envio-${variant}`
  return (
    <div className="ship-estimate" data-variant={variant} aria-busy={checking}>
      <label className="ship-estimate-pick" htmlFor={id}><Truck size={18} weight="fill" aria-hidden="true" /> Envío a
        <select id={id} value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">tu departamento</option>
          {sorted.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
        </select>
      </label>
      <p className="ship-estimate-value" aria-live="polite">
        {!state ? <span className="ship-estimate-hint">Elígelo para ver cuánto cuesta.</span>
          : failed && !quote ? <span className="ship-estimate-hint">No pudimos calcularlo ahora.</span>
          : checking && !quote ? <CircleNotch className="animate-spin" size={18} aria-label="Calculando el envío" />
          : !ship ? null
          : !ship.ships ? <span className="ship-estimate-bad"><WarningCircle size={16} weight="fill" aria-hidden="true" /> Por ahora no enviamos allí</span>
          : cost === 0 ? <strong className="ship-estimate-free"><Gift size={16} weight="fill" aria-hidden="true" /> Gratis</strong>
          : <strong>{money(cost ?? 0)}</strong>}
      </p>
      {ship?.ships && cost !== 0 && ship.missingForFree ? <p className="ship-estimate-note">Te faltan {money(ship.missingForFree)} para el envío gratis a {ship.name.replace(/\.$/, "")}.</p> : null}
      {variant === "product" && state && ship?.ships && <p className="ship-estimate-note">
        Por este producto. En el carrito ves el envío de todo tu pedido.{profile.legal.shipping && <> <Link href="/politica-de-envios">Ver todas las tarifas</Link></>}
      </p>}
    </div>
  )
}
