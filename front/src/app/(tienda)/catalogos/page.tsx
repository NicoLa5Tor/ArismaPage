import type { Metadata } from "next"
import { httpStoreProfile } from "../../../modules/shared/adapters/http-store-profile"
import { robotsFor } from "../../../modules/shared/domain/store-profile"
import { staticCatalogs } from "../../../modules/catalogs/adapters/static-catalog-source"
import { CatalogsHome } from "../../../modules/catalogs/ui/catalogs-home"

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Catálogos de material didáctico, sellos y laboratorios",
    description: "Hojea en línea los catálogos de Arisma: material didáctico, sellos educativos, láminas, laboratorios y ludotecas. Acerca el detalle y cotiza.",
    robots: robotsFor(await httpStoreProfile.load(), { index: true, follow: true }),
    alternates: { canonical: "/catalogos" },
  }
}

export default async function CatalogsPage() {
  return <CatalogsHome catalogs={await staticCatalogs.list()} />
}
