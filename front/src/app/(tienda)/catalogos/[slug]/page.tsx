import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { httpStoreProfile } from "../../../../modules/shared/adapters/http-store-profile"
import { robotsFor } from "../../../../modules/shared/domain/store-profile"
import { httpCatalogs } from "../../../../modules/catalogs/adapters/http-catalog-source"
import { pageSrc, parsePage } from "../../../../modules/catalogs/domain/catalog"
import { CatalogPages } from "../../../../modules/catalogs/ui/catalog-pages"

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const catalog = await httpCatalogs.find((await params).slug)
  if (!catalog) return {}
  return {
    title: `Catálogo de ${catalog.title.toLowerCase()}`,
    description: `${catalog.summary} Míralo en línea, descárgalo y cotiza. ${catalog.pages} páginas.`,
    robots: robotsFor(await httpStoreProfile.load(), { index: true, follow: true }),
    alternates: { canonical: `/catalogos/${catalog.slug}` },
    openGraph: { images: [pageSrc(catalog, 1)] },
  }
}

/** A catalog: its pages one under another, with its own bar to go back, download the PDF or ask for a quote. */
export default async function CatalogReaderPage({ params, searchParams }: Props) {
  const catalog = await httpCatalogs.find((await params).slug)
  if (!catalog) notFound()
  return (
    <main id="contenido" className="storefront catalog">
      <CatalogPages catalog={catalog} initialPage={parsePage((await searchParams).p, catalog.pages)} />
    </main>
  )
}
