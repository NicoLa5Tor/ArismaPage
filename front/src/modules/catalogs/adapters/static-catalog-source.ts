import { readFile } from "node:fs/promises"
import path from "node:path"
import type { CatalogSource } from "../application/catalog-source"
import type { Catalog, LogoSlot } from "../domain/catalog"

const UPLOADS = "https://arisma.com.co/wp-content/uploads"

/** The six catalogs in the order the store shows them: what each holds, and where its original PDF lives. */
const ENTRIES = [
  { slug: "material-didactico", short: "Didáctico", summary: "Ayudas y herramientas pedagógicas para el aula, de preescolar a bachillerato.", pdfUrl: `${UPLOADS}/2023/05/Catalogo-1-Material-Didactico-2023-24.pdf` },
  { slug: "sellos-didacticos", short: "Sellos", summary: "Sellos y timbres educativos para calificar, motivar y enseñar.", pdfUrl: `${UPLOADS}/2023/05/Catalogo-2-Sellos-Didacticos-o-Timbres-Educativos-2023-24.pdf` },
  { slug: "laminas-y-mapas", short: "Láminas", summary: "Láminas y mapas educativos en gran formato para decorar y enseñar.", pdfUrl: `${UPLOADS}/2023/05/Catalogo-3-Laminas-y-Mapas-Educativos-en-Gran-formato-2023-24.pdf` },
  { slug: "laboratorios-de-ciencias", short: "Ciencias", summary: "Equipos y materiales de ciencias naturales y laboratorios modulares.", pdfUrl: `${UPLOADS}/2022/09/Catalogo-4-Materiales-de-Ciencias-naturales-y-Laboratorios-Modulares-2023-24.pdf` },
  { slug: "ludotecas", short: "Ludotecas", summary: "Ludotecas y rincones pedagógicos para jugar y aprender.", pdfUrl: `${UPLOADS}/2023/05/Catalogo-5-Ludotecas-y-Rincones-Pedagogicos-2023-24.pdf` },
  { slug: "economia-circular", short: "Circular", summary: "Portafolio de servicios de educación en economía circular.", pdfUrl: `${UPLOADS}/2023/05/Catalogo-6-Portafolio-de-servicios-en-Economia-Circular.pdf` },
] as const

type Manifest = { slug: string; title: string; pages: number; ratio: number; pdfBytes: number }

async function load(entry: (typeof ENTRIES)[number]): Promise<Catalog | null> {
  try {
    const file = path.join(process.cwd(), "public", "catalogos", entry.slug, "manifest.json")
    const manifest = JSON.parse(await readFile(file, "utf8")) as Manifest
    const logos = await readFile(path.join(process.cwd(), "public", "catalogos", entry.slug, "logo.json"), "utf8")
      .then((raw) => (JSON.parse(raw) as { pages: Record<string, LogoSlot> }).pages)
      .catch(() => undefined) // most catalogs have no red band, so no logo file
    return { slug: entry.slug, title: manifest.title, short: entry.short, summary: entry.summary, pages: manifest.pages, ratio: manifest.ratio, pdfBytes: manifest.pdfBytes, pdfUrl: entry.pdfUrl, logos }
  } catch {
    return null // a catalog whose pages were not generated is left out instead of breaking the section
  }
}

/** Reads the catalogs that scripts/build-catalogs.py wrote into public/catalogos. */
export const staticCatalogs: CatalogSource = {
  async list() {
    return (await Promise.all(ENTRIES.map(load))).filter((catalog): catalog is Catalog => catalog !== null)
  },
  async find(slug) {
    const entry = ENTRIES.find((candidate) => candidate.slug === slug)
    return entry ? load(entry) : null
  },
}
