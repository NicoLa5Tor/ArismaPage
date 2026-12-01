"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle, CloudArrowUp, Copy, Database, DownloadSimple, HardDrives, Images, WarningCircle } from "@phosphor-icons/react"
import { usePort } from "../../shared/ui/ports"
import { useSession } from "../../shared/ui/admin-context"
import { Async, Badge, Card, type Tone, useLoad } from "../../shared/ui/parts"
import { Segmented, Switch } from "../../shared/ui/rich"
import type { SettingsPort } from "../application/settings-port"
import { type BackupPolicy, type BackupRun, type BackupStatus, type Frequency, type HistoricalStatus, type MirrorTarget, type StorageStatus, hourText, policyProblem, sizeText, weekdays } from "../domain/storage"

const message = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar")
const dates = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" })
const RUN: Record<BackupRun["status"], { label: string; tone: Tone }> = { RUNNING: { label: "En curso", tone: "info" }, OK: { label: "Listo", tone: "good" }, FAILED: { label: "Falló", tone: "bad" } }
const EVERY_MS = 2000

/** Ajustes → Archivos y respaldos: where the store keeps its files (its Cloudflare R2) and the copies of its database. */
export function StoragePanel() {
  const api = usePort<SettingsPort>("settings")
  const storage = useLoad(() => api.storage(), [])
  return <Async state={storage} label="Cargando el almacenamiento" rows={3}>{(data) => <div className="grid gap-4">
    <StorageCard initial={data} onChanged={storage.reload} />
    <HistoricalCard cloudInUse={data.settings.active} />
    <BackupsCard cloudInUse={data.settings.active} />
  </div>}</Async>
}

function StorageCard({ initial, onChanged }: { initial: StorageStatus; onChanged: () => void }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const [status, setStatus] = useState(initial)
  const [form, setForm] = useState({ endpoint: initial.settings.endpoint, bucket: initial.settings.bucket, accessKeyId: initial.settings.accessKeyId, secret: "" })
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const set = <K extends keyof typeof form>(key: K, value: string) => setForm(f => ({ ...f, [key]: value }))
  const active = status.settings.active, copy = status.copy
  const saved = Boolean(status.settings.endpoint && status.settings.bucket && status.secretStored)

  // while the files are being copied, ask how it goes; when it ends, the whole tab reloads (the backups depend on it)
  useEffect(() => {
    if (!copy.running) return
    const timer = window.setInterval(() => {
      api.storage().then(next => { setStatus(next); if (!next.copy.running) { window.clearInterval(timer); if (next.copy.done) { notify("Los archivos de la tienda ya están en la nube."); onChanged() } } }).catch(() => undefined)
    }, EVERY_MS)
    return () => window.clearInterval(timer)
  }, [api, copy.running, notify, onChanged])

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("")
    try { const next = await api.saveStorage(form, csrf); setStatus(next); set("secret", ""); notify("Conexión probada y guardada.") }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  async function startCopy() {
    setBusy(true); setError("")
    try { setStatus(await api.copyToCloud(csrf)) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  const share = copy.total > 0 ? Math.round((copy.copied / copy.total) * 100) : 0
  return <Card icon={CloudArrowUp} title="Almacenamiento en la nube" subtitle="Fotos, catálogos, facturas y respaldos de la tienda en tu Cloudflare R2, fuera de este servidor"
    actions={<Badge tone={active ? "good" : "warn"}>{active ? "En la nube" : "En el servidor"}</Badge>}>
    <form onSubmit={save} className="mt-4 grid gap-4">
      {error && <p role="alert" className="glass-alert">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="glass-label">ID de la cuenta de Cloudflare<input className="glass-field" value={form.endpoint} spellCheck={false} autoComplete="off" onChange={e => set("endpoint", e.target.value)} placeholder="0123456789abcdef0123456789abcdef" />
          <span className="text-xs text-stone-500">Está en R2, a la derecha de Overview. También sirve la dirección S3 completa (https://…).</span></label>
        <label className="glass-label">Bucket<input className="glass-field" value={form.bucket} spellCheck={false} autoComplete="off" disabled={active} onChange={e => set("bucket", e.target.value)} placeholder="arisma-archivos" />
          {active && <span className="text-xs text-stone-500">La tienda ya guarda sus archivos aquí; el bucket no se cambia desde el panel.</span>}</label>
        <label className="glass-label">Access Key ID<input className="glass-field" value={form.accessKeyId} spellCheck={false} autoComplete="off" onChange={e => set("accessKeyId", e.target.value)} /></label>
        <label className="glass-label">Secret Access Key<input className="glass-field" type="password" autoComplete="new-password" spellCheck={false} value={form.secret} onChange={e => set("secret", e.target.value)} placeholder={status.secretStored ? "Guardada · escribe para cambiarla" : "Sin guardar"} />
          <span className="text-xs text-stone-500">Se guarda cifrada y no se vuelve a mostrar.</span></label>
      </div>
      <p className="text-xs text-stone-500">En Cloudflare crea el bucket y un token de API de R2 con permiso de lectura y escritura solo sobre ese bucket. Antes de guardar, la tienda escribe, lee y borra un archivo de prueba: si algo falla, no se guarda.</p>
      <div><button className="glass-cta" disabled={busy || copy.running}>{busy ? "Probando…" : "Probar y guardar"}</button></div>
    </form>

    {saved && !active && status.serverStorage && <div className="glass-subpanel mt-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><HardDrives size={18} aria-hidden="true" /> Tus archivos siguen en este servidor</p>
      <p className="text-sm text-stone-400">Cópialos a la nube. Cuando estén todos, la tienda pasa a usarla sola. Los de este servidor no se borran: quedan como copia.</p>
      {(copy.running || copy.total > 0) && <div className="glass-meter" aria-live="polite"><div><span>{copy.running ? "Copiando" : copy.done ? "Copiados" : "Copia detenida"}</span>
        <i role="progressbar" aria-valuemin={0} aria-valuemax={copy.total} aria-valuenow={copy.copied} aria-label={`${copy.copied} de ${copy.total} archivos`}><b style={{ width: `${share}%` }} /></i><span>{copy.copied} de {copy.total}</span></div></div>}
      {copy.error && <p role="alert" className="glass-alert">{copy.error}. Vuelve a intentarlo: lo que ya se copió no se copia otra vez.</p>}
      <div><button type="button" className="glass-cta" disabled={busy || copy.running} onClick={() => void startCopy()}>{copy.running ? "Copiando…" : copy.error ? "Reintentar la copia" : "Copiar mis archivos a la nube"}</button></div>
    </div>}
    {active && <p className="glass-success mt-4" role="status"><span className="flex items-center gap-2"><CheckCircle size={18} weight="fill" aria-hidden="true" /> Los archivos de la tienda se guardan en el bucket {status.settings.bucket}.</span></p>}
  </Card>
}

function BackupsCard({ cloudInUse }: { cloudInUse: boolean }) {
  const api = usePort<SettingsPort>("settings")
  const state = useLoad(() => api.backups(), [])
  return <Async state={state} label="Cargando los respaldos" rows={2}>{(data) => <div className="grid gap-4"><BackupsForm initial={data} cloudInUse={cloudInUse} /><MirrorCard initial={data} cloudInUse={cloudInUse} /></div>}</Async>
}

/** The product photos imported with their old address: brought into the store's storage so the old site no longer matters. */
function HistoricalCard({ cloudInUse }: { cloudInUse: boolean }) {
  const api = usePort<SettingsPort>("settings")
  const state = useLoad(() => api.historicalImages(), [])
  return <Async state={state} label="Revisando las fotos" rows={1}>{(data) => <HistoricalForm initial={data} cloudInUse={cloudInUse} />}</Async>
}

function HistoricalForm({ initial, cloudInUse }: { initial: HistoricalStatus; cloudInUse: boolean }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const [status, setStatus] = useState(initial)
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const run = status.run
  useEffect(() => {
    if (!run.running) return
    const timer = window.setInterval(() => {
      api.historicalImages().then(next => { setStatus(next); if (!next.run.running) { window.clearInterval(timer); notify(`Fotos traídas: ${next.run.brought} de ${next.run.total}.`) } }).catch(() => undefined)
    }, EVERY_MS)
    return () => window.clearInterval(timer)
  }, [api, run.running, notify])
  async function start() {
    setBusy(true); setError("")
    try { setStatus(await api.bringHistoricalImages(csrf)) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  if (status.pending === 0 && run.total === 0) return null
  const done = run.brought + run.failedCount
  const share = run.total > 0 ? Math.round((done / run.total) * 100) : 0
  return <Card icon={Images} title="Fotos del sitio anterior" subtitle="Fotos de productos que todavía se cargan desde la página vieja. Tráelas para que la tienda no dependa de ella"
    actions={<Badge tone={status.pending === 0 ? "good" : "warn"}>{status.pending === 0 ? "Todas en la tienda" : `${status.pending.toLocaleString("es-CO")} por traer`}</Badge>}>
    <div className="mt-4 grid gap-4">
      {error && <p role="alert" className="glass-alert">{error}</p>}
      {!cloudInUse && status.pending > 0 && <p className="text-sm text-stone-400">Hazlo después de pasar los archivos a la nube (arriba): así las fotos quedan directo allá.</p>}
      {(run.running || run.total > 0) && <div className="glass-meter" aria-live="polite"><div><span>{run.running ? "Trayendo" : "Última vez"}</span>
        <i role="progressbar" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={done} aria-label={`${done} de ${run.total} fotos revisadas`}><b style={{ width: `${share}%` }} /></i><span>{run.brought} de {run.total}</span></div></div>}
      {run.failedCount > 0 && !run.running && <details className="glass-subpanel">
        <summary className="cursor-pointer text-sm font-semibold">{run.failedCount} no se pudieron traer: siguen saliendo del sitio anterior</summary>
        <ul className="mt-2 grid gap-1 text-xs text-stone-400">{run.failed.map(f => <li key={f.url}><strong className="text-stone-200">{f.productTitle}</strong> · {f.reason}</li>)}</ul>
        {run.failedCount > run.failed.length && <p className="mt-2 text-xs text-stone-500">Y {run.failedCount - run.failed.length} más.</p>}
        <p className="mt-2 text-xs text-stone-500">Sube otra foto a esos productos desde Productos, o vuelve a intentarlo más tarde.</p>
      </details>}
      {status.pending > 0 && <div><button type="button" className="glass-cta" disabled={busy || run.running} onClick={() => void start()}>{run.running ? "Trayendo…" : run.total > 0 ? "Intentar las que faltan" : "Traer las fotos"}</button></div>}
    </div>
  </Card>
}

/** The second copy of the files, outside the cloud storage: on the store's server or in another storage of its own. */
function MirrorCard({ initial, cloudInUse }: { initial: BackupStatus; cloudInUse: boolean }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const [status, setStatus] = useState(initial.mirror)
  const [form, setForm] = useState({ ...initial.mirror.settings, secret: "" })
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }))
  const last = status.last, running = last?.status === "RUNNING"
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => { api.backups().then(next => setStatus(next.mirror)).catch(() => undefined) }, EVERY_MS * 2)
    return () => window.clearInterval(timer)
  }, [api, running])
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("")
    try { const next = await api.saveMirror(form, csrf); setStatus(next.mirror); set({ secret: "" }); notify(next.mirror.settings.enabled ? "Copia de los archivos guardada." : "Copia de los archivos apagada.") }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  async function now() {
    setBusy(true); setError("")
    try { setStatus((await api.mirrorNow(csrf)).mirror); notify("Copiando los archivos. Puede tardar unos minutos la primera vez."); window.setTimeout(() => { api.backups().then(next => setStatus(next.mirror)).catch(() => undefined) }, 1500) }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  const on = status.settings.enabled && cloudInUse
  return <Card icon={Copy} title="Copia de seguridad de los archivos" subtitle="Una copia de cada foto, catálogo y factura fuera de tu nube, por si algo se borra allá"
    actions={<Badge tone={on ? "good" : "neutral"}>{on ? "Activa" : "Apagada"}</Badge>}>
    {!cloudInUse ? <p className="mt-4 flex items-center gap-2 text-sm text-stone-400"><WarningCircle size={18} aria-hidden="true" /> Disponible cuando los archivos de la tienda estén en la nube.</p>
      : <form onSubmit={save} className="mt-4 grid gap-4">
        {error && <p role="alert" className="glass-alert">{error}</p>}
        <Switch title="Copiar los archivos cada día" hint="A la misma hora de los respaldos. Solo viaja lo nuevo, y del respaldo de la base solo el último." checked={form.enabled} onChange={v => set({ enabled: v })} />
        <div className="grid gap-2"><span className="glass-label">Dónde</span>
          <Segmented<MirrorTarget> label="Destino de la copia" value={form.target} options={[{ value: "SERVER", label: "Servidor de la tienda" }, { value: "CUSTOM", label: "Otro almacenamiento" }]} onChange={v => set({ target: v })} />
          <span className="text-xs text-stone-500">{form.target === "SERVER" ? "Sin costo. Queda fuera de Cloudflare: si algo le pasa a tu cuenta de R2, los archivos siguen aquí." : "Cualquier servicio S3: otra cuenta de R2, Backblaze B2, Amazon S3 o Wasabi. Debe ser otro bucket."}</span>
          {form.target === "SERVER" && !status.serverStorage && <span className="text-xs text-amber-300">Este servidor no tiene almacenamiento propio: elige otro almacenamiento.</span>}
        </div>
        {form.target === "CUSTOM" && <div className="grid gap-4 sm:grid-cols-2">
          <label className="glass-label">Dirección S3 o ID de la cuenta de Cloudflare<input className="glass-field" value={form.endpoint} spellCheck={false} autoComplete="off" onChange={e => set({ endpoint: e.target.value })} placeholder="https://s3.us-west-004.backblazeb2.com" /></label>
          <label className="glass-label">Bucket<input className="glass-field" value={form.bucket} spellCheck={false} autoComplete="off" onChange={e => set({ bucket: e.target.value })} /></label>
          <label className="glass-label">Access Key ID<input className="glass-field" value={form.accessKeyId} spellCheck={false} autoComplete="off" onChange={e => set({ accessKeyId: e.target.value })} /></label>
          <label className="glass-label">Secret Access Key<input className="glass-field" type="password" autoComplete="new-password" spellCheck={false} value={form.secret} onChange={e => set({ secret: e.target.value })} placeholder={status.secretStored ? "Guardada · escribe para cambiarla" : "Sin guardar"} /></label>
        </div>}
        <p className="text-xs text-stone-500">Lo que se borre en la nube se queda en la copia 30 días más, por si fue un error.</p>
        {last && <p className="text-sm text-stone-400">Última copia: {dates.format(new Date(last.startedAt))} · <Badge tone={RUN[last.status].tone}>{RUN[last.status].label}</Badge>{last.detail ? ` · ${last.detail}` : ""}{last.size ? ` · ${sizeText(last.size)} copiados` : ""}{last.error ? ` · ${last.error}` : ""}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="glass-cta" disabled={busy}>{busy ? "Guardando…" : form.target === "CUSTOM" ? "Probar y guardar" : "Guardar"}</button>
          {status.settings.enabled && <button type="button" className="glass-chip" disabled={busy || running} onClick={() => void now()}>{running ? "Copiando…" : "Copiar ahora"}</button>}
        </div>
      </form>}
  </Card>
}

function BackupsForm({ initial, cloudInUse }: { initial: BackupStatus; cloudInUse: boolean }) {
  const api = usePort<SettingsPort>("settings")
  const { csrf, notify } = useSession()
  const [status, setStatus] = useState(initial)
  const [policy, setPolicy] = useState<BackupPolicy>(initial.policy)
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const set = (patch: Partial<BackupPolicy>) => setPolicy(p => ({ ...p, ...patch }))
  const running = status.runs.some(r => r.status === "RUNNING")
  const problem = policyProblem(policy)
  const ready = status.ready && cloudInUse

  // a copy in progress (by the schedule or "Respaldar ahora") is followed until it ends
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => { api.backups().then(setStatus).catch(() => undefined) }, EVERY_MS * 2)
    return () => window.clearInterval(timer)
  }, [api, running])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (problem) { setError(problem); return }
    setBusy(true); setError("")
    try { const next = await api.saveBackups(policy, csrf); setStatus(next); setPolicy(next.policy); notify(next.policy.enabled ? "Respaldos guardados." : "Respaldos automáticos apagados.") }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  async function now() {
    setBusy(true); setError("")
    try { setStatus(await api.backupNow(csrf)); notify("Respaldo en curso. Aparece abajo en unos segundos."); window.setTimeout(() => { api.backups().then(setStatus).catch(() => undefined) }, 1500) }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  return <Card icon={Database} title="Respaldos de la base de datos" subtitle="Copias cifradas de pedidos, clientes, productos y ajustes en tu almacenamiento en la nube"
    actions={<Badge tone={status.policy.enabled && ready ? "good" : "neutral"}>{status.policy.enabled && ready ? "Automáticos" : "Apagados"}</Badge>}>
    {!ready ? <p className="mt-4 flex items-center gap-2 text-sm text-stone-400"><WarningCircle size={18} aria-hidden="true" /> Disponibles cuando los archivos de la tienda estén en la nube (arriba). Los respaldos se guardan allí, nunca en este servidor.</p>
      : <form onSubmit={save} className="mt-4 grid gap-4">
        {error && <p role="alert" className="glass-alert">{error}</p>}
        <Switch title="Respaldar automáticamente" hint="La tienda hace la copia sola, a la hora que elijas." checked={policy.enabled} onChange={v => set({ enabled: v })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2"><span className="glass-label">Cada cuánto</span>
            <Segmented<Frequency> label="Frecuencia" value={policy.frequency} options={[{ value: "DAILY", label: "Diario" }, { value: "WEEKLY", label: "Semanal" }]} onChange={v => set({ frequency: v })} /></div>
          {policy.frequency === "WEEKLY" && <label className="glass-label">Día<select className="glass-field" value={policy.day} onChange={e => set({ day: e.target.value as BackupPolicy["day"] })}>{weekdays.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>}
          <label className="glass-label">Hora (Colombia)<select className="glass-field" value={policy.hour} onChange={e => set({ hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourText(h)}</option>)}</select></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="glass-label">Respaldos que se guardan<input className="glass-field" type="number" min={1} max={60} value={policy.keepRecent} onChange={e => set({ keepRecent: Number(e.target.value) })} />
            <span className="text-xs text-stone-500">Al llegar a {policy.keepRecent || "ese número"}, el siguiente borra el más viejo.</span></label>
          <label className="glass-label">Mensuales que se guardan<input className="glass-field" type="number" min={0} max={36} value={policy.keepMonthly} onChange={e => set({ keepMonthly: Number(e.target.value) })} />
            <span className="text-xs text-stone-500">El primer respaldo de cada mes se guarda aparte. 0: ninguno.</span></label>
        </div>
        {status.policy.enabled && status.next && <p className="text-sm text-stone-400">Próximo respaldo: {dates.format(new Date(status.next))}.</p>}
        <div className="flex flex-wrap gap-2">
          <button className="glass-cta" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
          <button type="button" className="glass-chip" disabled={busy || running} onClick={() => void now()}>{running ? "Respaldando…" : "Respaldar ahora"}</button>
        </div>
      </form>}
    {status.runs.length > 0 && <ul className="mt-4 grid gap-2" aria-label="Respaldos recientes">
      {status.runs.map(r => <li key={r.id} className="glass-subpanel flex flex-wrap items-center justify-between gap-2 py-2">
        <span className="grid">
          <span className="text-sm font-semibold">{dates.format(new Date(r.startedAt))}</span>
          <span className="text-xs text-stone-500">{r.kind === "MONTHLY" ? "Mensual" : "Frecuente"}{r.trigger === "MANUAL" ? " · a mano" : ""}{r.size != null ? ` · ${sizeText(r.size)}` : ""}{r.removedAt ? " · ya rotado" : ""}{r.error ? ` · ${r.error}` : ""}</span>
        </span>
        <span className="flex items-center gap-2">
          <Badge tone={RUN[r.status].tone}>{RUN[r.status].label}</Badge>
          {r.status === "OK" && !r.removedAt && <a className="glass-chip" href={api.backupFileUrl(r.id)} download><DownloadSimple size={14} aria-hidden="true" /> Descargar</a>}
        </span>
      </li>)}
    </ul>}
    <p className="mt-4 text-xs text-stone-500">Los respaldos van cifrados con la llave del servidor. Para restaurar uno se necesita esa llave; restaurar se hace a mano, no desde el panel.</p>
  </Card>
}
