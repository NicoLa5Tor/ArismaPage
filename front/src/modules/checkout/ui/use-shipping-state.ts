"use client"

import { useEffect, useState } from "react"
import { useAccount } from "../../account/ui/account-context"
import { useAddressBookPort } from "../../account/ui/use-address-book"
import { departments } from "../../shared/domain/colombia"

const KEY = "norpress_envio_departamento"
/** Told to every part of the page that shows a delivery price (product, cart drawer, cart) when the department changes. */
const CHANGED = "norpress:envio-departamento"
const valid = (code: string | null | undefined) => Boolean(code && departments.some((d) => d.code === code))

/**
 * The department delivery is priced for before checkout: the one the shopper chose last on this browser, else the
 * department of their default address when they are signed in. Every place that uses it shows the same one, and a
 * change in one is seen by the others at once. Only a convenience: the checkout prices the address they pick.
 */
export function useShippingState(): [string, (code: string) => void] {
  const { session } = useAccount()
  const book = useAddressBookPort()
  const [state, setState] = useState("")

  useEffect(() => {
    const follow = (e: Event) => { const code = (e as CustomEvent<string>).detail; setState(valid(code) ? code : "") }
    window.addEventListener(CHANGED, follow)
    let stored: string | null = null
    try { stored = window.localStorage.getItem(KEY) } catch { /* private window: nothing remembered */ }
    if (valid(stored)) { queueMicrotask(() => setState(stored!)); return () => window.removeEventListener(CHANGED, follow) }
    let live = true
    if (session) book.addresses().then((found) => {
      const main = found.find((a) => a.isDefault) ?? found[0]
      if (live && main && valid(main.state)) setState((current) => current || main.state)
    }).catch(() => { /* the shopper picks it */ })
    return () => { live = false; window.removeEventListener(CHANGED, follow) }
  }, [session, book])

  function choose(code: string) {
    setState(code)
    try { if (code) window.localStorage.setItem(KEY, code); else window.localStorage.removeItem(KEY) } catch { /* kept for this visit */ }
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: code }))
  }
  return [state, choose]
}
