"use client"

import { useState } from "react"
import { Check, Copy } from "@phosphor-icons/react"

/** A read-only address with a button that copies it, for pasting into another service's panel. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false)
  async function copy() {
    setFailed(false)
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { setFailed(true) }
  }
  return <div className="grid gap-2">
    <label className="glass-label">{label}
      <span className="flex flex-wrap items-center gap-2">
        <input className="glass-field min-w-0 flex-1" readOnly value={value} onFocus={e => e.currentTarget.select()} spellCheck={false} />
        <button type="button" className="glass-chip" disabled={!value} onClick={() => void copy()}>{copied ? <><Check aria-hidden /> Copiada</> : <><Copy aria-hidden /> Copiar</>}</button>
      </span>
    </label>
    {failed && <p className="glass-field-error" role="alert">No se pudo copiar. Selecciona la dirección y cópiala a mano.</p>}
  </div>
}
