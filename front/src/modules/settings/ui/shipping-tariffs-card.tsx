"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import { HandPointing, MapTrifold, X } from "@phosphor-icons/react"
import { useSession, usePort } from "../../shared/ui/admin-context"
import { Card } from "../../shared/ui/parts"
import { Segmented } from "../../shared/ui/rich"
import type { SettingsPort } from "../application/settings-port"
import { type Shipping, shippingError } from "../domain/settings"
import { departments } from "../../shared/domain/colombia"
import { priceText, shippingFor } from "../../shared/domain/shipping"
import {
  type Draft, type PriceDraft, CLOSED_COLOR, amountOf, changeDepartments, closedCodes, draftOf, draftProblem,
  keyOf, nameOf, percentOf, priceColors, priceKeys, priceOf, rulesOf, sameRules, samePrice,
} from "../domain/shipping-tariffs"
import { ColombiaMap } from "./colombia-map"
import { departmentNeighbors } from "../domain/colombia-map"

const pesos = (value: number) => `$${Math.round(value).toLocaleString("es-CO")}`
const digits = (value: string) => value.replace(/[^\d]/g, "")
const decimal = (value: string) => value.replace(/[^\d,.]/g, "").replace(".", ",")
const sorted = departments.slice().sort((a, b) => a.name.localeCompare(b.name, "es"))
/** "$10.000 + 15 %", or what is missing while it cannot be read. */
function title(p: PriceDraft): string {
  const rate = amountOf(p.rate), percent = percentOf(p.percent)
  if (rate == null || Number.isNaN(rate) || percent == null || Number.isNaN(percent)) return "Precio sin terminar"
  if (rate === 0 && percent === 0) return "Sin costo"
  return priceText({ rate, percent })
}
const freeText = (p: PriceDraft) => { const free = amountOf(p.freeFrom); return free ? `gratis desde ${pesos(free)}` : "" }

/**
 * What delivery costs in each department. The map shows them all, each in the color of its price; picking one (on the
 * map or in the finder) shows only that department: its price, whether it follows the general tariff or has no
 * deliveries, and the others that pay the same. `saved` is the rule set as stored; onSaved hands back what was saved.
 */
export function ShippingTariffsCard({ saved, onSaved, storeState }: { saved: Shipping; onSaved: (value: Shipping) => void; storeState: string }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const [draft, setDraft] = useState<Draft>(() => draftOf(saved))
  const [picked, setPicked] = useState<string | null>(null) // a department code, or "general"
  const [hover, setHover] = useState<string | null>(null)
  // a price several departments share is changed for all of them unless "only this one" is chosen; picking resets it
  const [scope, setScope] = useState<"group" | "one">("group")
  const pick = (code: string | null) => { setPicked(code); setScope("group") }
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  // when the card is narrow the picked department sits under the map: bring it into view if it is out of sight
  useEffect(() => {
    const detail = picked ? document.getElementById("ship-detail") : null
    if (detail && detail.getBoundingClientRect().top > window.innerHeight - 160) detail.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [picked])

  const base = { pickup: saved.pickup, minimumOrder: saved.minimumOrder }
  const problem = draftProblem(draft)
  const rules = problem ? null : rulesOf(draft, base)
  const dirty = rules == null || !sameRules(rules, saved)
  const keys = priceKeys(draft)
  const colors = useMemo(() => priceColors(draft, departmentNeighbors), [draft])
  const colorOf = (code: string) => { const k = keyOf(draft, code); return k === "closed" ? CLOSED_COLOR : colors.get(k) ?? CLOSED_COLOR }
  const describe = (code: string) => {
    const p = priceOf(draft, code)
    if (!p) return "sin envío"
    return `${title(p)}${freeText(p) ? `, ${freeText(p)}` : ""}`
  }

  const update = (next: Draft) => { setDraft(next); setError("") }
  function discard() { setDraft(draftOf(saved)); setError("") }
  async function save(e: FormEvent) {
    e.preventDefault()
    const issue = problem?.text ?? (rules ? shippingError(rules) : null)
    if (issue || !rules) { setError(issue ?? "Revisa los valores"); if (problem) setPicked(problem.code); return }
    setBusy(true); setError("")
    try {
      const stored = await api.saveShipping(rules, csrf)
      onSaved(stored); setDraft(draftOf(stored))
      notify("Precios de envío guardados. Los clientes ya los ven en el carrito y al pagar.")
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudieron guardar los precios") } finally { setBusy(false) }
  }

  const shown = hover ?? picked
  const department = picked
  const same = department ? samePrice(draft, department) : []
  const targets = department ? (same.length && scope === "group" ? [department, ...same] : [department]) : []
  const closed = closedCodes(draft)

  return <Card icon={MapTrifold} title="Precios de envío" subtitle="Elige un departamento en el mapa para ver y cambiar lo que paga. Cada precio es un valor fijo más un porcentaje del valor de los productos sin IVA.">
    <form onSubmit={save} className="ship-shell mt-4" noValidate>
      <div className="ship-board">
      <div className="ship-map-col">
        <div className="ship-map-frame">
          <label className="ship-map-find"><span className="sr-only">Buscar un departamento</span>
            <select className="glass-field" value={picked ?? ""} onChange={(e) => pick(e.target.value || null)}>
              <option value="">Buscar un departamento…</option>
              {sorted.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
            </select></label>
          <ColombiaMap selected={targets} onPick={(code) => pick(code === picked ? null : code)} onHover={setHover}
            fill={colorOf} label={(code) => `${nameOf(code)}: ${describe(code)}`}
            dim={(code) => targets.length > 1 && !targets.includes(code)} />
          <p className="ship-map-caption" aria-live="polite">{shown
            ? <><span className="ship-swatch" style={{ background: colorOf(shown) }} /><strong>{nameOf(shown)}</strong><span>{describe(shown)}</span></>
            : <span>Los departamentos del mismo color pagan lo mismo.</span>}</p>
        </div>
      </div>

      <div className="ship-detail-col" id="ship-detail">
        {!picked ? <div className="ship-empty-pick">
          <HandPointing size={32} aria-hidden="true" />
          <p><strong>Elige un departamento</strong><span>Tócalo en el mapa o búscalo arriba del mapa para ver lo que paga y cambiarlo.</span></p>
          <ul className="ship-summary" aria-label="Resumen de envíos">
            <li><strong>{departments.length - closed.length}</strong> con envío</li>
            <li><strong>{keys.length}</strong> {keys.length === 1 ? "precio distinto" : "precios distintos"}</li>
            <li data-tone={closed.length ? "bad" : undefined}><strong>{closed.length}</strong> sin envío</li>
          </ul>
        </div>
          : <DepartmentPanel code={picked} draft={draft} color={colorOf(picked)} isStore={picked === storeState} rules={rules} same={same} scope={scope} onScope={setScope}
            onChange={(patch) => update(changeDepartments(draft, targets, patch))} onClose={() => pick(null)} />}
      </div>
      </div>

      {(dirty || error) && <div className="ship-dock"><div className="ship-save" role="region" aria-label="Guardar precios de envío">
        {error || problem ? <p role="alert" className="ship-save-error">{error || problem?.text}</p> : <p>Tienes cambios sin guardar.</p>}
        <div className="ship-save-actions">
          <button type="button" className="glass-chip" onClick={discard} disabled={busy || !dirty}>Descartar</button>
          <button className="glass-cta" disabled={busy || !dirty}>{busy ? "Guardando…" : "Guardar precios"}</button>
        </div>
      </div></div>}
    </form>
  </Card>
}

/** One department: whether it pays its own price, the general one or has no deliveries, and that price. */
/**
 * One department: its price and, when others pay the same, two buttons that say whether a change reaches all of them
 * (the map marks them) or only this one.
 */
function DepartmentPanel({ code, draft, color, isStore, rules, same, scope, onScope, onChange, onClose }: {
  code: string; draft: Draft; color: string; isStore: boolean; rules: Shipping | null; same: string[]; scope: "group" | "one"; onScope: (scope: "group" | "one") => void
  onChange: (patch: Partial<Draft["departments"][string]>) => void; onClose: () => void
}) {
  const row = draft.departments[code], price = priceOf(draft, code)
  return <section className="ship-detail" style={{ ["--tariff" as string]: color }} aria-labelledby="ship-detail-title">
    <header>
      <span className="ship-swatch" style={{ background: color }} />
      <h3 id="ship-detail-title">{nameOf(code)}</h3>
      {isStore && <span className="glass-badge" data-tone="info">Tu tienda</span>}
      <button type="button" className="glass-icon-button" aria-label="Cerrar" onClick={onClose}><X size={16} aria-hidden="true" /></button>
    </header>
    <p className="ship-detail-price">{price ? <><strong>{title(price)}</strong>{freeText(price) && <span>{freeText(price)}</span>}</> : <strong>Sin envío</strong>}</p>

    {same.length > 0 && <div className="ship-scope">
      <Segmented label="A qué departamentos se aplica el cambio" value={scope} onChange={onScope}
        options={[{ value: "group", label: `Los ${same.length + 1} que pagan lo mismo` }, { value: "one", label: `Solo ${nameOf(code)}` }]} />
      <p className="ship-detail-note">{scope === "group"
        ? <>Lo que cambies aquí también cambia en {same.map(nameOf).join(", ")}.</>
        : <>Al cambiarlo, {nameOf(code)} queda con su propio precio y {same.length === 1 ? nameOf(same[0]) : "los demás"} sigue{same.length === 1 ? "" : "n"} igual.</>}</p>
    </div>}

    {row.mode === "closed"
      ? <p className="ship-detail-note">Hoy la tienda no despacha a {nameOf(code)}. <button type="button" className="glass-link" onClick={() => onChange({ mode: "own" })}>Volver a enviar</button></p>
      : <PriceFields value={row} onChange={onChange} idPrefix={`ship-${code}`} />}

    {price && <Preview rules={rules} code={code} />}
  </section>
}

function PriceFields({ value, onChange, idPrefix }: { value: PriceDraft; onChange: (patch: Partial<PriceDraft>) => void; idPrefix: string }) {
  return <div className="ship-tariff-fields">
    <label className="glass-label">Valor fijo
      <span className="glass-money"><span aria-hidden="true">$</span><input id={`${idPrefix}-rate`} className="glass-field" inputMode="numeric" placeholder="0" value={value.rate}
        aria-invalid={amountOf(value.rate) == null || Number.isNaN(amountOf(value.rate)) || undefined} onChange={(e) => onChange({ rate: digits(e.target.value) })} /></span></label>
    <label className="glass-label">Porcentaje
      <span className="ship-percent"><input className="glass-field" inputMode="decimal" placeholder="0" value={value.percent}
        aria-invalid={Number.isNaN(percentOf(value.percent)) || undefined} onChange={(e) => onChange({ percent: decimal(e.target.value) })} /><span aria-hidden="true">%</span></span></label>
    <label className="glass-label ship-field-wide">Gratis desde
      <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" placeholder="Nunca" value={value.freeFrom}
        aria-invalid={Number.isNaN(amountOf(value.freeFrom)) || undefined} onChange={(e) => onChange({ freeFrom: digits(e.target.value) })} /></span></label>
    <p className="ship-fields-note">El porcentaje se toma del valor de los productos sin IVA. «Gratis desde» se cuenta con IVA; vacío, nunca es gratis.</p>
  </div>
}

/** What a sample order would pay for delivery there, with the prices on screen (saved or not). */
function Preview({ rules, code }: { rules: Shipping | null; code: string }) {
  const [net, setNet] = useState("100000")
  const value = amountOf(net) ?? 0
  const quote = rules && !Number.isNaN(value) ? shippingFor(rules, code, Math.round(value * 1.19), value) : null
  return <div className="ship-sim">
    <label className="glass-label">Compra sin IVA
      <span className="glass-money"><span aria-hidden="true">$</span><input className="glass-field" inputMode="numeric" value={net} onChange={(e) => setNet(digits(e.target.value))} /></span></label>
    <p className="ship-sim-result" aria-live="polite"><span className="ship-sim-label">Envío</span>{!quote ? <span>Revisa los valores</span> : !quote.ships ? <strong>Sin envío</strong>
      : quote.cost === 0 ? <strong>Gratis</strong>
      : <><strong>{pesos(quote.cost ?? 0)}</strong>{quote.percent ? <small>{quote.rate ? `${pesos(quote.rate)} + ` : ""}{quote.percent} % de {pesos(value)}</small> : null}</>}</p>
  </div>
}


