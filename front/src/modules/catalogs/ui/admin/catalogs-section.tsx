"use client"

import { useEffect, useState } from "react"
import { ArrowSquareOut, BookOpen, CircleNotch, FilePdf, ImageSquare, PencilSimple, Plus, Trash, UploadSimple, WarningCircle } from "@phosphor-icons/react"
import { useCan, useSession } from "../../../shared/ui/admin-context"
import { Async, Badge, useLoad } from "../../../shared/ui/parts"
import { megabytes, pageSrc } from "../../domain/catalog"
import { fileProblem, type AdminCatalog } from "../../domain/admin-catalog"
import { CatalogForm } from "./catalog-form"
import { useCatalogAdmin } from "./use-catalog-admin"

const message = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar el cambio")

/** Panel section «Catálogos»: create catalogs with their cover and PDF; the store shows each one once its PDF is ready. */
export function CatalogsSection() {
  const api = useCatalogAdmin()
  const canEdit = useCan()("CATALOG_EDIT")
  const state = useLoad(() => api.list(), [])
  // the list as loaded, then as each change and each check while a PDF is processed leave it
  const [catalogs, setCatalogs] = useState<AdminCatalog[] | null>(null)
  const [form, setForm] = useState<{ catalog: AdminCatalog | null } | null>(null)
  const all = catalogs ?? state.data ?? []
  const working = all.some((c) => c.processing === "processing")

  // while a PDF is being turned into pages, the list checks every few seconds until it is done
  useEffect(() => {
    if (!working) return
    const timer = setInterval(() => { void api.list().then(setCatalogs).catch(() => undefined) }, 4000)
    return () => clearInterval(timer)
  }, [working, api])

  const put = (next: AdminCatalog) => setCatalogs(all.some((c) => c.slug === next.slug) ? all.map((c) => (c.slug === next.slug ? next : c)) : [...all, next])
  const drop = (slug: string) => setCatalogs(all.filter((c) => c.slug !== slug))
  const create = canEdit ? <button type="button" className="glass-cta" onClick={() => setForm({ catalog: null })}><Plus size={16} weight="bold" aria-hidden="true" /> Nuevo catálogo</button> : undefined

  return <div className="glass-scroll">
    <div className="catalog-admin-head">
      <p className="text-sm text-stone-400">Cada catálogo es su PDF: las hojas que se ven en la tienda salen solas de él y es el mismo que se descarga. Aparece en la tienda cuando su PDF está listo.</p>
      {all.length > 0 && create}
    </div>
    <Async state={state} label="Cargando catálogos" rows={3} empty={{ icon: BookOpen, title: "Todavía no hay catálogos", hint: "Crea el primero con su portada y su PDF.", action: create, when: (list) => list.length === 0 && !catalogs?.length }}>
      {() => <ul className="catalog-shelf-admin">{all.map((catalog) => <CatalogCard key={catalog.slug} catalog={catalog} onChange={put} onRemoved={drop} onEdit={() => setForm({ catalog })} />)}</ul>}
    </Async>
    {form && <CatalogForm catalog={form.catalog} onSaved={put} onClose={() => setForm(null)} />}
  </div>
}

function CatalogCard({ catalog, onChange, onRemoved, onEdit }: { catalog: AdminCatalog; onChange: (catalog: AdminCatalog) => void; onRemoved: (slug: string) => void; onEdit: () => void }) {
  const api = useCatalogAdmin()
  const { csrf, notify } = useSession()
  const canEdit = useCan()("CATALOG_EDIT")
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [confirm, setConfirm] = useState(false)
  const pdf = api.pdfHref(catalog)
  const cover = api.coverSrc(catalog) ?? (catalog.sheets.length ? pageSrc(catalog, 1, "thumb") : null)
  const live = catalog.sheets.length > 0

  async function run(action: () => Promise<void>) {
    setBusy(true); setError("")
    try { await action() } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  const uploadPdf = (file: File | undefined) => {
    if (!file) return
    const problem = fileProblem(file, "pdf")
    if (problem) { setError(problem); return }
    void run(async () => { onChange(await api.uploadPdf(catalog.slug, file, csrf)); notify("PDF subido. Las hojas se están preparando; la tienda muestra las de antes hasta que terminen.") })
  }
  const remove = () => void run(async () => { await api.remove(catalog.slug, csrf); onRemoved(catalog.slug); notify(`«${catalog.title}» eliminado de la tienda.`) })

  return <li className="glass-subpanel catalog-admin-card" aria-busy={busy || undefined}>
    {cover ? <img src={cover} alt="" width={72} height={96} loading="lazy" /> : <span className="catalog-admin-empty" aria-hidden="true"><ImageSquare size={28} /></span>}
    <div className="grid min-w-0 content-start gap-2">
      <strong className="text-sm font-semibold">{catalog.title}</strong>
      <span className="text-xs text-stone-400">{catalog.hasPdf ? `${catalog.sheets.length} hojas${catalog.pdfBytes ? ` · PDF de ${megabytes(catalog.pdfBytes)}` : ""}` : "Sin PDF todavía: no se muestra en la tienda"}</span>
      {!catalog.hasCover && <span className="text-xs text-amber-200">Sin portada: la estantería usa la primera hoja.</span>}
      {catalog.processing === "processing" && <span role="status"><Badge tone="info"><CircleNotch size={12} className="animate-spin" aria-hidden="true" /> Preparando las hojas del PDF…</Badge></span>}
      {catalog.processing === "failed" && <p role="alert" className="catalog-admin-error"><WarningCircle size={16} aria-hidden="true" />{catalog.processingError ?? "No se pudo convertir el PDF."}</p>}
      {error && <p role="alert" className="catalog-admin-error"><WarningCircle size={16} aria-hidden="true" />{error}</p>}
      {confirm
        ? <div className="glass-confirm-inline" role="alertdialog" aria-label={`Eliminar ${catalog.title}`}>
          <span>Se quita de la tienda con su PDF y sus hojas. No se puede deshacer.</span>
          <span className="flex flex-wrap gap-2">
            <button type="button" className="glass-chip glass-chip-danger" disabled={busy} onClick={remove}>{busy ? "Eliminando…" : "Eliminar"}</button>
            <button type="button" className="glass-chip" autoFocus disabled={busy} onClick={() => setConfirm(false)}>No</button>
          </span>
        </div>
        : <div className="flex flex-wrap gap-2">
          {canEdit && <button type="button" className="glass-chip" disabled={busy} onClick={onEdit}><PencilSimple size={16} aria-hidden="true" /> Editar</button>}
          {canEdit && <label className="glass-chip cursor-pointer" aria-disabled={busy || undefined}><UploadSimple size={16} aria-hidden="true" /> {busy ? "Subiendo…" : catalog.hasPdf ? "Cambiar PDF" : "Subir PDF"}
            <input type="file" accept="application/pdf" className="sr-only" disabled={busy} onChange={(e) => { uploadPdf(e.target.files?.[0]); e.target.value = "" }} /></label>}
          {pdf && <a className="glass-chip" href={pdf} target="_blank" rel="noopener noreferrer"><FilePdf size={16} aria-hidden="true" /> Ver PDF</a>}
          {live && <a className="glass-chip" href={`/catalogos/${catalog.slug}`} target="_blank" rel="noopener noreferrer"><ArrowSquareOut size={16} aria-hidden="true" /> Ver en la tienda</a>}
          {canEdit && <button type="button" className="glass-icon-button glass-icon-danger" aria-label={`Eliminar ${catalog.title}`} disabled={busy} onClick={() => setConfirm(true)}><Trash size={16} aria-hidden="true" /></button>}
        </div>}
    </div>
  </li>
}
