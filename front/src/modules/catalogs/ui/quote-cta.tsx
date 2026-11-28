"use client"

import { WhatsappLogo } from "@phosphor-icons/react"
import { useQuoteLink } from "../../storefront/ui/quote-link"
import { useWhatsapp } from "../../shared/ui/store-profile"

/** «Cotizar» for a catalog: WhatsApp with the catalog's name when signed in, the sign in first otherwise. */
export function QuoteCta({ catalog, children }: { catalog?: string; children: React.ReactNode }) {
  const whatsappUrl = useWhatsapp()
  const message = catalog ? `Hola, estaba viendo el catálogo "${catalog}" y quiero cotizar.` : "Hola, estaba viendo los catálogos y quiero cotizar."
  const link = useQuoteLink(whatsappUrl(message))
  if (!link.href) return null
  return (
    <a className="button-primary" href={link.href} {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      <WhatsappLogo size={20} weight="fill" aria-hidden="true" />
      {children}
    </a>
  )
}
