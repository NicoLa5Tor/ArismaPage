import { Gift, Truck, WarningCircle } from "@phosphor-icons/react"
import { money, type ShippingQuote } from "../domain/checkout"

/**
 * Says plainly what the shopper pays for delivery and where, next to the totals: "Envío a Antioquia: $15.000, ya
 * sumado al total". amount is what the store's quote charges (null while there is no delivery priced). estimate: on
 * the cart page, where the price is worked out from a department, not from the address of the order yet.
 */
export function ShippingNotice({ id, shipping, amount, couponFree, pickup, estimate = false }: {
  id?: string; shipping: ShippingQuote | null; amount: number | null; couponFree: boolean; pickup: boolean; estimate?: boolean
}) {
  if (!shipping) return null
  if (!shipping.ships) return (
    <p id={id} className="shipping-notice squircle" data-tone="bad" role="alert">
      <WarningCircle size={20} weight="fill" aria-hidden="true" />
      <span><strong>Por ahora no hacemos envíos a {shipping.name}</strong>
        <small>{estimate ? (pickup ? "Puedes recoger tu pedido en la tienda o enviarlo a otro departamento." : "Puedes enviarlo a otro departamento.") : (pickup ? "Elige otra dirección o recoge tu pedido en la tienda." : "Elige una dirección en otro departamento.")}</small></span>
    </p>
  )
  const free = amount === 0
  return (
    <p id={id} className="shipping-notice squircle" data-tone={free ? "good" : "info"} aria-live="polite">
      {free ? <Gift size={20} weight="fill" aria-hidden="true" /> : <Truck size={20} weight="fill" aria-hidden="true" />}
      <span>
        <strong>{free ? `Envío gratis a ${shipping.name}${couponFree ? " con tu cupón" : ""}` : `Envío a ${shipping.name}: ${money(amount ?? shipping.cost ?? 0)}`}</strong>
        <small>{free ? "No te cobramos el envío en este pedido." : estimate ? "Te lo cobramos junto con los productos; ya va sumado en el total con envío." : "Te cobramos este envío junto con los productos y ya está sumado al total a pagar."}</small>
      </span>
    </p>
  )
}
