// Creates the store's catalogs (the ones shown at /catalogos), still without pages: each one gets its pages when its PDF
// is uploaded in the panel (Catálogos). A catalog already in the database is left as it is.
//   CATALOGS_META  JSON list, in the order the store shows them: { slug, title, short, summary }
//   DATABASE_URL   the store database
// Dry run by default; pass --apply to write.
const fs = require('node:fs')
const { Client } = require('pg')
const metaFile = process.env.CATALOGS_META
if (!metaFile || !process.env.DATABASE_URL) throw new Error('Define CATALOGS_META and DATABASE_URL')
const dry = !process.argv.includes('--apply')
const db = new Client({ connectionString: process.env.DATABASE_URL })

async function main() {
  if (/\/postgres(\?|$)/.test(process.env.DATABASE_URL)) throw new Error('DATABASE_URL must point to the store database, not postgres')
  const catalogs = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
  await db.connect(); await db.query('BEGIN')
  const added = [], kept = []
  for (const [position, c] of catalogs.entries()) {
    const inserted = await db.query('INSERT INTO catalog_book(slug,title,short,summary,position) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [c.slug, c.title, c.short, c.summary, position])
    ;(inserted.rowCount ? added : kept).push(c.slug)
  }
  await db.query(dry ? 'ROLLBACK' : 'COMMIT')
  console.log(JSON.stringify({ dryRun: dry, committed: !dry, added, kept }, null, 2))
}
main().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.end())
