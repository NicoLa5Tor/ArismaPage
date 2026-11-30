"use client"

import { useEffect } from "react"

/** A link to a page of a catalog (`?p=12`) opens it there. */
export function ScrollToPage({ page }: { page: number }) {
  useEffect(() => { document.getElementById(`pagina-${page}`)?.scrollIntoView({ block: "start" }) }, [page])
  return null
}
