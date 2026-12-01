"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle, CloudArrowUp, Database, DownloadSimple, HardDrives, WarningCircle } from "@phosphor-icons/react"
import { usePort } from "../../shared/ui/ports"
import { useSession } from "../../shared/ui/admin-context"
import { Async, Badge, Card, type Tone, useLoad } from "../../shared/ui/parts"
import { Segmented, Switch } from "../../shared/ui/rich"
import type { SettingsPort } from "../application/settings-port"
import { type BackupPolicy, type BackupRun, type BackupStatus, type Frequency, type StorageStatus, hourText, policyProblem, sizeText, weekdays } from "../domain/storage"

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
  return <Async state={state} label="Cargando los respaldos" rows={2}>{(data) => <BackupsForm initial={data} cloudInUse={cloudInUse} />}</Async>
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
