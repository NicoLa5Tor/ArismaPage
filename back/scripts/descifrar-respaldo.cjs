// Opens a database backup downloaded from Ajustes → Archivos y respaldos (or straight from the bucket), so it can be
// restored with pg_restore. It needs the server's key, the NORPRESS_SECRETS_KEY of the server that made it.
//   NORPRESS_SECRETS_KEY=... node scripts/descifrar-respaldo.cjs 2026-12-01-030000.dump.enc respaldo.dump
// File: "NPB1", 12-byte nonce, AES-256-GCM encrypted dump, 16-byte tag at the end (see AesBackupCipher.java).
const fs = require('node:fs')
const crypto = require('node:crypto')

const [input, output] = process.argv.slice(2)
if (!input || !output) { console.error('Uso: node scripts/descifrar-respaldo.cjs <respaldo.dump.enc> <salida.dump>'); process.exit(2) }
const key = Buffer.from((process.env.NORPRESS_SECRETS_KEY || '').trim(), 'base64')
if (key.length !== 32) { console.error('Falta NORPRESS_SECRETS_KEY (la llave del servidor que hizo el respaldo, 32 bytes en base64)'); process.exit(2) }

const data = fs.readFileSync(input)
if (data.length < 32 || data.subarray(0, 4).toString('ascii') !== 'NPB1') { console.error('Ese archivo no es un respaldo de NorPress'); process.exit(1) }
const nonce = data.subarray(4, 16), tag = data.subarray(data.length - 16), body = data.subarray(16, data.length - 16)
try {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAuthTag(tag)
  fs.writeFileSync(output, Buffer.concat([decipher.update(body), decipher.final()]))
  console.log(`Listo: ${output}. Restáuralo con pg_restore --no-owner --no-privileges -d <base> ${output}`)
} catch {
  console.error('No se pudo abrir: la llave no es la del servidor que hizo este respaldo, o el archivo está dañado')
  process.exit(1)
}
