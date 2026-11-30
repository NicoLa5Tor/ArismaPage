"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import { FilePdf, ImageSquare, UploadSimple, WarningCircle } from "@phosphor-icons/react"
import { useSession } from "../../../shared/ui/admin-context"
import { Dialog } from "../../../shared/ui/parts"
import { fileProblem, infoProblem, LIMITS, type AdminCatalog, type CatalogInfo } from "../../domain/admin-catalog"
import { useCatalogAdmin } from "./use-catalog-admin"

const message = (e: unknown) => (e instanceof Error ? e.message : "No se pudo guardar el catálogo")

/**
 * A new catalog (title, cover and PDF are all needed) or the edit of one (cover and PDF only when they change). Saving
 * goes step by step; if a step fails the catalog already created stays, and the form keeps editing it.
 */
export function CatalogForm({ catalog: initial, onSaved, onClose }: { catalog: AdminCatalog | null; onSaved: (catalog: AdminCatalog) => void; onClose: () => void }) {
  const api = useCatalogAdmin()
  const { csrf, notify } = useSession()
  const [catalog, setCatalog] = useState(initial)
  const [info, setInfo] = useState<CatalogInfo>({ title: initial?.title ?? "", shortTitle: initial?.short ?? "", summary: initial?.summary ?? "" })
  const [cover, setCover] = useState<File | null>(null)
  const [pdf, setPdf] = useState<File | null>(null)
  const [step, setStep] = useState(""), [error, setError] = useState("")
  const isNew = catalog === null
  const busy = step !== ""
  const dirty = cover !== null || pdf !== null || info.title !== (initial?.title ?? "") || info.shortTitle !== (initial?.short ?? "") || info.summary !== (initial?.summary ?? "")

  // the chosen cover is shown before saving; its temporary address is released when it changes
  const coverUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover])
  useEffect(() => () => { if (coverUrl) URL.revokeObjectURL(coverUrl) }, [coverUrl])

  const pick = (kind: "pdf" | "cover") => (file: File | undefined) => {
    if (!file) return
    const problem = fileProblem(file, kind)
    if (problem) { setError(problem); return }
    setError("")
    if (kind === "pdf") setPdf(file); else setCover(file)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const problem = infoProblem(info) ?? (isNew && !cover ? "Elige la imagen de portada" : null) ?? (isNew && !pdf ? "Elige el PDF del catálogo" : null)
    if (problem) { setError(problem); return }
    setError("")
    let saved = catalog
    try {
      setStep(saved ? "Guardando los datos…" : "Creando el catálogo…")
      saved = saved ? await api.update(saved.slug, info, csrf) : await api.create(info, csrf)
      setCatalog(saved); onSaved(saved)
      if (cover) { setStep("Subiendo la portada…"); saved = await api.uploadCover(saved.slug, cover, csrf); setCover(null); onSaved(saved) }
      if (pdf) { setStep("Subiendo el PDF…"); saved = await api.uploadPdf(saved.slug, pdf, csrf); setPdf(null); onSaved(saved) }
      notify(pdf ? "Catálogo guardado. Las hojas del PDF se están preparando; aparece en la tienda cuando terminen." : "Catálogo guardado.")
      onClose()
    } catch (e) {
      setError(saved && isNew ? `${message(e)}. El catálogo ya quedó creado: corrige y vuelve a guardar.` : message(e))
    } finally { setStep("") }
  }

  const currentCover = coverUrl ?? (catalog ? api.coverSrc(catalog) : null)
  const field = (key: keyof CatalogInfo, label: string, max: number, hint?: string, area = false) =>
    <label className="glass-label">{label}
      {area
        ? <textarea className="glass-field" rows={3} maxLength={max} value={info[key]} disabled={busy} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} />
        : <input className="glass-field" maxLength={max} value={info[key]} disabled={busy} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} />}
      {hint && <span className="text-xs font-normal text-stone-400">{hint}</span>}
    </label>

  return <Dialog eyebrow="Catálogos" title={catalog ? `Editar «${catalog.title}»` : "Nuevo catálogo"} size="lg" busy={busy} onClose={onClose}
    confirmClose={dirty ? "Tienes cambios sin guardar en este catálogo." : null}
    footer={<div className="flex flex-wrap items-center gap-2">
      <button type="submit" form="catalog-form" className="glass-cta" disabled={busy}>{busy ? step : isNew ? "Crear catálogo" : "Guardar"}</button>
      <button type="button" className="glass-chip" disabled={busy} onClick={onClose}>Cancelar</button>
    </div>}>
    <form id="catalog-form" className="catalog-form" onSubmit={(e) => void save(e)} noValidate>
      <div className="grid content-start gap-4">
        {error && <p role="alert" className="glass-alert"><WarningCircle size={18} aria-hidden="true" />{error}</p>}
        {field("title", "Nombre del catálogo", LIMITS.title)}
        {field("shortTitle", "Palabra corta", LIMITS.short, "Se ve en grande detrás de la estantería, por ejemplo «Sellos».")}
        {field("summary", "Descripción", LIMITS.summary, "Una línea sobre lo que hay adentro. Se ve bajo la estantería.", true)}
        <div className="glass-label">PDF del catálogo
          <label className="catalog-file" aria-disabled={busy || undefined}>
            <FilePdf size={22} aria-hidden="true" />
            <span>{pdf ? `${pdf.name} · ${Math.max(1, Math.round(pdf.size / 1e6))} MB` : catalog?.hasPdf ? "Ya tiene PDF. Elige otro solo si lo quieres cambiar." : "Elige el PDF (máximo 60 MB)"}</span>
            <span className="glass-chip"><UploadSimple size={16} aria-hidden="true" /> Elegir</span>
            <input type="file" accept="application/pdf" className="sr-only" disabled={busy} onChange={(e) => { pick("pdf")(e.target.files?.[0]); e.target.value = "" }} />
          </label>
          <span className="text-xs font-normal text-stone-400">Las hojas que se ven en la tienda salen de este PDF y es el mismo que se descarga.</span>
        </div>
      </div>
      <div className="glass-label">Portada
        <label className="catalog-cover-pick" aria-disabled={busy || undefined}>
          {currentCover ? <img src={currentCover} alt={coverUrl ? "Portada nueva elegida" : "Portada actual"} /> : <span className="catalog-cover-empty"><ImageSquare size={32} aria-hidden="true" /><span>Elige la imagen de portada</span></span>}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { pick("cover")(e.target.files?.[0]); e.target.value = "" }} />
        </label>
        <span className="text-xs font-normal text-stone-400">JPG, PNG o WebP de máximo 5 MB, vertical como la tapa de un libro.</span>
      </div>
    </form>
  </Dialog>
}
