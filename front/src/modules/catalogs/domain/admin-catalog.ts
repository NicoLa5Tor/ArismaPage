import type { Sheet } from "./catalog"

/** Turning an uploaded PDF into pages: `processing` while it runs, `failed` with the reason when it could not. */
export type Processing = "ready" | "processing" | "failed"

/** A catalog as the panel sees it; one without a PDF yet has no pages and no ratio. */
export type AdminCatalog = {
  slug: string
  title: string
  short: string
  summary: string
  ratio: number | null
  pdfBytes: number | null
  hasPdf: boolean
  hasCover: boolean
  v: number
  processing: Processing
  processingError?: string
  sheets: Sheet[]
}

/** What the panel writes about a catalog. */
export type CatalogInfo = { title: string; shortTitle: string; summary: string }

/** Limits, the same the backend checks. */
export const LIMITS = { title: 120, short: 20, summary: 200 } as const
export const MAX_PDF_BYTES = 60 * 1024 * 1024
export const MAX_COVER_BYTES = 5 * 1024 * 1024

/** The problem with what was typed, or null when it can be saved. */
export function infoProblem(info: CatalogInfo): string | null {
  if (info.title.trim().length < 3) return "Escribe el nombre del catálogo (mínimo 3 caracteres)"
  if (!info.shortTitle.trim()) return "Escribe la palabra corta que se ve detrás de la estantería"
  return null
}

/** The problem with a file chosen as PDF or as cover, or null when it is fine. */
export function fileProblem(file: File, kind: "pdf" | "cover"): string | null {
  if (kind === "pdf") {
    if (file.type && file.type !== "application/pdf") return "Sube un archivo PDF"
    if (file.size > MAX_PDF_BYTES) return "El PDF debe pesar máximo 60 MB"
    return null
  }
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return "La portada debe ser una imagen JPG, PNG o WebP"
  if (file.size > MAX_COVER_BYTES) return "La portada debe pesar máximo 5 MB"
  return null
}
