// The store's cloud storage (Cloudflare R2) and the backups of its database, as the panel sees them.

export type Storage = { endpoint: string; bucket: string; accessKeyId: string; active: boolean }
/** How the copy of the files goes: total, copied so far, done (the store switched) or why it stopped. */
export type StorageCopy = { running: boolean; total: number; copied: number; done: boolean; error: string | null; startedAt: string | null; finishedAt: string | null }
/** The secret never comes back: only whether one is stored. serverStorage: the server has files to copy. */
export type StorageStatus = { settings: Storage; secretStored: boolean; serverStorage: boolean; copy: StorageCopy }
export type StorageInput = { endpoint: string; bucket: string; accessKeyId: string; secret: string }

export type Frequency = "DAILY" | "WEEKLY"
export type Weekday = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY"
export type BackupPolicy = { enabled: boolean; frequency: Frequency; day: Weekday; hour: number; keepRecent: number; keepMonthly: number }
export type BackupRun = {
  id: string; kind: "RECENT" | "MONTHLY" | "FILES"; trigger: "SCHEDULE" | "MANUAL"; status: "RUNNING" | "OK" | "FAILED"
  key: string | null; size: number | null; error: string | null; startedAt: string; finishedAt: string | null; removedAt: string | null; detail: string | null
}
/** ready: the store already uses its cloud storage, where the copies go. next: when the next scheduled copy runs. */
export type BackupStatus = { policy: BackupPolicy; ready: boolean; next: string | null; runs: BackupRun[]; mirror: MirrorStatus }

export const weekdays: { value: Weekday; label: string }[] = [
  { value: "MONDAY", label: "Lunes" }, { value: "TUESDAY", label: "Martes" }, { value: "WEDNESDAY", label: "Miércoles" }, { value: "THURSDAY", label: "Jueves" },
  { value: "FRIDAY", label: "Viernes" }, { value: "SATURDAY", label: "Sábado" }, { value: "SUNDAY", label: "Domingo" },
]

/** 0 → "12:00 a. m.", 15 → "3:00 p. m.", as people in Colombia read the time. */
export function hourText(hour: number) {
  const h = hour % 12 === 0 ? 12 : hour % 12
  return `${h}:00 ${hour < 12 ? "a. m." : "p. m."}`
}

/** 1536 → "1,5 KB"; null → "". */
export function sizeText(bytes: number | null) {
  if (bytes == null) return ""
  const units = ["B", "KB", "MB", "GB"]
  let value = bytes, unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: unit === 0 ? 0 : 1 }).format(value)} ${units[unit]}`
}

/** A broken number or one out of range is a message; null when the policy can be saved. */
export function policyProblem(p: BackupPolicy) {
  if (!Number.isInteger(p.keepRecent) || p.keepRecent < 1 || p.keepRecent > 60) return "Guarda entre 1 y 60 respaldos."
  if (!Number.isInteger(p.keepMonthly) || p.keepMonthly < 0 || p.keepMonthly > 36) return "Guarda entre 0 y 36 respaldos mensuales."
  return null
}

/** Product photos still loading from the previous site, and how bringing them went. */
export type HistoricalFailure = { productId: string; productTitle: string; url: string; reason: string }
export type HistoricalRun = { running: boolean; total: number; brought: number; failedCount: number; failed: HistoricalFailure[]; startedAt: string | null; finishedAt: string | null }
export type HistoricalStatus = { pending: number; run: HistoricalRun }

/** Where the second copy of the files goes: the store's server, or another S3 storage of its own. */
export type MirrorTarget = "SERVER" | "CUSTOM"
export type MirrorSettings = { enabled: boolean; target: MirrorTarget; endpoint: string; bucket: string; accessKeyId: string }
export type MirrorStatus = { settings: MirrorSettings; secretStored: boolean; serverStorage: boolean; last: BackupRun | null }
export type MirrorInput = MirrorSettings & { secret: string }
