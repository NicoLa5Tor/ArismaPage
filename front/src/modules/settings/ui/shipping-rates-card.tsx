"use client"

import { useMemo, useState, type FormEvent } from "react"
import { ArrowCounterClockwise, CheckSquare, MagnifyingGlass, MapTrifold, X } from "@phosphor-icons/react"
import { useSession, usePort } from "../../shared/ui/admin-context"
import { Card } from "../../shared/ui/parts"
import { Segmented } from "../../shared/ui/rich"
import type { SettingsPort } from "../application/settings-port"
import { type RateDraft, type Shipping, draftOf, rulesFrom, shippingError } from "../domain/settings"
import { departments, regions } from "../../shared/domain/colombia"
import { shippingRange } from "../../shared/domain/shipping"

type Filter = "all" | "own" | "closed"
const pesos = (value: number) => `$${Math.round(value).toLocaleString("es-CO")}`
const simple = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const isAmount = (text: string) => text.trim() === "" || (/^\d+$/.test(text.trim()) && Number(text) <= 100_000_000)
const sameRules = (a: Shipping, b: Shipping) => a.generalRate === b.generalRate && a.generalFreeFrom === b.generalFreeFrom && JSON.stringify(a.departments) === JSON.stringify(b.departments)
const nameOf = (code: string) => departments.find((d) => d.code === code)?.name ?? code

/**
 * What delivery costs in each department: a general rate for every department without its own, and per department
 * its own rate, its own "free from" and whether the store delivers there at all. Rows can be set one by one or many
 * at once (search, a region, or a selection). `saved` is the rule set as stored; onSaved hands back what was saved.
 */
export function ShippingRatesCard({ saved, onSaved, storeState }: { saved: Shipping; onSaved: (value: Shipping) => void; storeState: string }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const start = () => Object.fromEntries(departments.map((d) => [d.code, draftOf(saved, d.code)])) as Record<string, RateDraft>
  const [rows, setRows] = useState(start)
  const [general, setGeneral] = useState({ rate: String(saved.generalRate), freeFrom: saved.generalFreeFrom == null ? "" : String(saved.generalFreeFrom) })
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<Filter>("all")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState({ rate: "", freeFrom: "" })
  const [busy, setBusy] = useState(false), [error, setError] = useState("")

  const draft = useMemo(() => {
    if (!isAmount(general.rate) || general.rate.trim() === "" || !isAmount(general.freeFrom) || Object.values(rows).some((r) => !isAmount(r.rate) || !isAmount(r.freeFrom))) return null
    return rulesFrom({ generalRate: Number(general.rate), generalFreeFrom: general.freeFrom.trim() === "" ? null : Number(general.freeFrom), pickup: saved.pickup, minimumOrder: saved.minimumOrder }, rows)
  }, [rows, general, saved.pickup, saved.minimumOrder])
  const dirty = draft == null || !sameRules(rulesFrom(saved, start()), draft)
  const range = shippingRange(draft ?? saved)
  const own = departments.filter((d) => rows[d.code].rate.trim() !== "" && rows[d.code].ships).length
  const closed = departments.filter((d) => !rows[d.code].ships).length

  const visible = (code: string) => {
    const row = rows[code]
    if (filter === "own" && (row.rate.trim() === "" || !row.ships)) return false
    if (filter === "closed" && row.ships) return false
    return !query.trim() || simple(nameOf(code)).includes(simple(query.trim()))
  }
  const change = (code: string, patch: Partial<RateDraft>) => setRows((all) => {
    const next = { ...all[code], ...patch }
    // a "free from" on a row that still follows the general rate gives it the general rate as its own
    if (patch.freeFrom !== undefined && patch.freeFrom.trim() !== "" && next.rate.trim() === "") next.rate = general.rate
    if (patch.rate !== undefined && patch.rate.trim() === "") next.freeFrom = ""
    return { ...all, [code]: next }
  })
  const toggle = (code: string) => setSelected((s) => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n })
  const toggleRegion = (codes: string[]) => setSelected((s) => {
    const shown = codes.filter(visible), all = shown.every((c) => s.has(c)), n = new Set(s)
    shown.forEach((c) => (all ? n.delete(c) : n.add(c)))
    return n
  })
  const applyBulk = (patch: (row: RateDraft) => RateDraft) => setRows((all) => {
    const next = { ...all }
    selected.forEach((code) => { next[code] = patch(next[code]) })
    return next
  })
  function applyPrice() {
    if (!isAmount(bulk.rate) || !isAmount(bulk.freeFrom) || (bulk.rate.trim() === "" && bulk.freeFrom.trim() === "")) { setError("Escribe una tarifa o un valor de envío gratis en pesos para aplicarlo a la selección."); return }
    setError("")
    applyBulk((row) => ({ ships: true, rate: bulk.rate.trim() || row.rate || general.rate, freeFrom: bulk.freeFrom.trim() !== "" ? bulk.freeFrom.trim() : bulk.rate.trim() ? "" : row.freeFrom }))
    notify(`Precio aplicado a ${selected.size} ${selected.size === 1 ? "departamento" : "departamentos"}. Recuerda guardar.`)
  }
  function discard() { setRows(start()); setGeneral({ rate: String(saved.generalRate), freeFrom: saved.generalFreeFrom == null ? "" : String(saved.generalFreeFrom) }); setSelected(new Set()); setError("") }

  async function save(e: FormEvent) {
    e.preventDefault(); setError("")
    if (!draft) { setError("Revisa los valores marcados: van en pesos, solo con números."); return }
    const problem = shippingError(draft)
    if (problem) { setError(problem); return }
    setBusy(true)
    try { const stored = await api.saveShipping(draft, csrf); onSaved(stored); setSelected(new Set()); notify("Precios de envío guardados. Los clientes ya los ven en el carrito y al pagar.") }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudieron guardar los precios") } finally { setBusy(false) }
  }

  const shownRegions = regions.map((r) => ({ ...r, shown: r.codes.filter(visible) })).filter((r) => r.shown.length > 0)
  const generalHint = general.rate.trim() && isAmount(general.rate) ? `${Number(general.rate).toLocaleString("es-CO")} (general)` : "General"

  return <Card icon={MapTrifold} title="Precios de envío por departamento" subtitle="Pesos con IVA incluido. El cliente ve el precio de su departamento en el carrito y antes de pagar.">
    <form onSubmit={save} className="ship-rates mt-4" noValidate>
      <ul className="ship-summary" aria-label="Resumen de envíos">
        <li><strong>{own}</strong> con precio propio</li>
        <li><strong>{departments.length - own - closed}</strong> con la tarifa general</li>
        <li data-tone={closed ? "bad" : undefined}><strong>{closed}</strong> sin envío</li>
        <li>{range.min === range.max ? <>Todos a <strong>{pesos(range.min)}</strong></> : <>De <strong>{pesos(range.min)}</strong> a <strong>{pesos(range.max)}</strong></>}</li>
      </ul>

      <fieldset className="ship-general">
        <legend>Tarifa general</legend>
        <p>Se cobra en los departamentos que no tienen precio propio.</p>
        <div className="ship-general-fields">
          <label className="glass-label">Tarifa
            <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" required aria-invalid={!isAmount(general.rate) || general.rate.trim() === "" || undefined} value={general.rate} onChange={(e) => setGeneral({ ...general, rate: e.target.value.replace(/[^\d]/g, "") })} /></span></label>
          <label className="glass-label">Gratis desde <span className="text-xs text-stone-400">(opcional)</span>
            <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" placeholder="Nunca gratis" aria-invalid={!isAmount(general.freeFrom) || undefined} value={general.freeFrom} onChange={(e) => setGeneral({ ...general, freeFrom: e.target.value.replace(/[^\d]/g, "") })} /></span></label>
        </div>
      </fieldset>

      <div className="ship-tools">
        <label className="glass-search"><MagnifyingGlass size={18} aria-hidden="true" /><span className="sr-only">Buscar departamento</span>
          <input className="glass-field" type="search" placeholder="Buscar departamento" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button type="button" aria-label="Borrar búsqueda" onClick={() => setQuery("")}><X size={14} aria-hidden="true" /></button>}</label>
        <Segmented label="Mostrar" value={filter} onChange={setFilter} options={[{ value: "all", label: "Todos" }, { value: "own", label: `Precio propio · ${own}` }, { value: "closed", label: `Sin envío · ${closed}` }]} />
      </div>

      {shownRegions.length === 0 ? <p className="ship-empty">Ningún departamento coincide con «{query}». <button type="button" className="glass-link" onClick={() => { setQuery(""); setFilter("all") }}>Ver todos</button></p>
        : shownRegions.map((region) => {
          const all = region.shown.every((c) => selected.has(c))
          return <section key={region.id} className="ship-region" aria-labelledby={`ship-${region.id}`}>
            <header><h3 id={`ship-${region.id}`}>{region.name} <span>{region.shown.length}</span></h3>
              <button type="button" className="ship-select" aria-pressed={all} onClick={() => toggleRegion(region.codes)}><CheckSquare size={16} weight={all ? "fill" : "regular"} aria-hidden="true" /> {all ? "Quitar selección" : "Seleccionar región"}</button></header>
            <ul className="ship-rows">{region.shown.map((code) => {
              const row = rows[code], ownRate = row.rate.trim() !== "", name = nameOf(code)
              return <li key={code} className="ship-row" data-closed={!row.ships || undefined} data-selected={selected.has(code) || undefined}>
                <label className="ship-row-name"><input type="checkbox" className="ship-check" checked={selected.has(code)} onChange={() => toggle(code)} aria-label={`Seleccionar ${name}`} />
                  <span><strong>{name}</strong>
                    <span className="ship-row-tags">{code === storeState && <span className="glass-badge" data-tone="info">Tu tienda</span>}
                      {!row.ships ? <span className="glass-badge" data-tone="bad">Sin envío</span> : ownRate ? <span className="glass-badge" data-tone="good">Precio propio</span> : <span className="glass-badge" data-tone="neutral">General</span>}</span></span></label>
                <label className="ship-row-field"><span>Tarifa</span>
                  <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" disabled={!row.ships} placeholder={generalHint} aria-label={`Tarifa a ${name}`} aria-invalid={!isAmount(row.rate) || undefined} value={row.rate} onChange={(e) => change(code, { rate: e.target.value.replace(/[^\d]/g, "") })} /></span></label>
                <label className="ship-row-field"><span>Gratis desde</span>
                  <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" disabled={!row.ships} placeholder={ownRate ? "Nunca" : general.freeFrom ? `${Number(general.freeFrom).toLocaleString("es-CO")} (general)` : "Nunca"} aria-label={`Envío gratis a ${name} desde`} aria-invalid={!isAmount(row.freeFrom) || undefined} value={row.freeFrom} onChange={(e) => change(code, { freeFrom: e.target.value.replace(/[^\d]/g, "") })} /></span></label>
                <div className="ship-row-end">
                  <label className="ship-ships"><input type="checkbox" role="switch" className="glass-switch" checked={row.ships} onChange={(e) => change(code, { ships: e.target.checked })} aria-label={`Enviamos a ${name}`} /><span>{row.ships ? "Enviamos" : "No enviamos"}</span></label>
                  {ownRate && row.ships && <button type="button" className="glass-icon-button" title="Usar la tarifa general" aria-label={`Usar la tarifa general en ${name}`} onClick={() => change(code, { rate: "", freeFrom: "" })}><ArrowCounterClockwise size={16} aria-hidden="true" /></button>}
                </div>
              </li>
            })}</ul>
          </section>
        })}

      <div className="ship-dock">
        {selected.size > 0 && <div className="glass-bulk ship-bulk" role="region" aria-label="Cambiar varios departamentos">
          <span className="ship-bulk-count"><strong>{selected.size}</strong> {selected.size === 1 ? "seleccionado" : "seleccionados"}</span>
          <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" placeholder="Tarifa" aria-label="Tarifa para los seleccionados" value={bulk.rate} onChange={(e) => setBulk({ ...bulk, rate: e.target.value.replace(/[^\d]/g, "") })} /></span>
          <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" placeholder="Gratis desde" aria-label="Envío gratis desde, para los seleccionados" value={bulk.freeFrom} onChange={(e) => setBulk({ ...bulk, freeFrom: e.target.value.replace(/[^\d]/g, "") })} /></span>
          <button type="button" className="glass-chip glass-chip-primary" onClick={applyPrice}>Aplicar</button>
          <button type="button" className="glass-chip" onClick={() => applyBulk((r) => ({ ...r, rate: "", freeFrom: "" }))}>Usar la general</button>
          <button type="button" className="glass-chip" onClick={() => applyBulk((r) => ({ ...r, ships: true }))}>Enviar</button>
          <button type="button" className="glass-chip glass-chip-danger" onClick={() => applyBulk((r) => ({ ...r, ships: false }))}>No enviar</button>
          <button type="button" className="glass-icon-button" aria-label="Quitar la selección" title="Quitar la selección" onClick={() => setSelected(new Set())}><X size={16} aria-hidden="true" /></button>
        </div>}
        {(dirty || error) && <div className="ship-save" role="region" aria-label="Guardar precios de envío">
          {error ? <p role="alert" className="ship-save-error">{error}</p> : <p>Tienes cambios sin guardar.</p>}
          <div className="ship-save-actions">
            <button type="button" className="glass-chip" onClick={discard} disabled={busy || !dirty}>Descartar</button>
            <button className="glass-cta" disabled={busy || !dirty}>{busy ? "Guardando…" : "Guardar precios"}</button>
          </div>
        </div>}
      </div>
    </form>
  </Card>
}
