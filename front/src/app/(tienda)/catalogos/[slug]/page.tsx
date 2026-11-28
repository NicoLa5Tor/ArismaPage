import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { httpStoreProfile } from "../../../../modules/shared/adapters/http-store-profile"
import { robotsFor } from "../../../../modules/shared/domain/store-profile"
import { staticCatalogs } from "../../../../modules/catalogs/adapters/static-catalog-source"
import { pageSrc, parsePage } from "../../../../modules/catalogs/domain/catalog"
import { ReaderClient } from "./reader-client"

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const catalog = await staticCatalogs.find((await params).slug)
  if (!catalog) return {}
  return {
    title: `Catálogo de ${catalog.title.toLowerCase()}`,
    description: `${catalog.summary} Hojéalo en línea, acerca el detalle y cotiza. ${catalog.pages} páginas.`,
    robots: robotsFor(await httpStoreProfile.load(), { index: true, follow: true }),
    alternates: { canonical: `/catalogos/${catalog.slug}` },
    openGraph: { images: [pageSrc(catalog, 1)] },
  }
}

/** The reader takes the whole window: no store header, the catalog is what the visitor came for. */
export default async function CatalogReaderPage({ params, searchParams }: Props) {
  const catalog = await staticCatalogs.find((await params).slug)
  if (!catalog) notFound()
  return (
    <main id="contenido" className="storefront catalog">
      <ReaderClient catalog={catalog} initialPage={parsePage((await searchParams).p, catalog.pages)} />
    </main>
  )
}
