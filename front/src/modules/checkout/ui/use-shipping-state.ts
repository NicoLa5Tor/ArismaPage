"use client"

import { useEffect, useState } from "react"
import { useAccount } from "../../account/ui/account-context"
import { useAddressBookPort } from "../../account/ui/use-address-book"
import { departments } from "../../shared/domain/colombia"

const KEY = "norpress_envio_departamento"
const valid = (code: string | null | undefined) => Boolean(code && departments.some((d) => d.code === code))

/**
 * The department the cart prices delivery for: the one the shopper chose last on this browser, else the department
 * of their default address when they are signed in. Only a convenience: the checkout prices the address they pick.
 */
export function useShippingState(): [string, (code: string) => void] {
  const { session } = useAccount()
  const book = useAddressBookPort()
  const [state, setState] = useState("")

  useEffect(() => {
    let stored: string | null = null
    try { stored = window.localStorage.getItem(KEY) } catch { /* private window: nothing remembered */ }
    if (valid(stored)) { queueMicrotask(() => setState(stored!)); return }
    if (!session) return
    let live = true
    book.addresses().then((found) => {
      const main = found.find((a) => a.isDefault) ?? found[0]
      if (live && main && valid(main.state)) setState((current) => current || main.state)
    }).catch(() => { /* the shopper picks it */ })
    return () => { live = false }
  }, [session, book])

  function choose(code: string) {
    setState(code)
    try { if (code) window.localStorage.setItem(KEY, code); else window.localStorage.removeItem(KEY) } catch { /* kept for this visit */ }
  }
  return [state, choose]
}
