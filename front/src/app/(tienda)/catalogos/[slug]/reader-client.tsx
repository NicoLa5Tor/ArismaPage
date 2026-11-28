"use client"

import { httpCatalogText } from "../../../../modules/catalogs/adapters/http-catalog-text"
import type { Catalog } from "../../../../modules/catalogs/domain/catalog"
import { BookReader } from "../../../../modules/catalogs/ui/book-reader"

/** Composition root of the reader: gives it the source of the catalog text. */
export function ReaderClient({ catalog, initialPage }: { catalog: Catalog; initialPage: number }) {
  return <BookReader catalog={catalog} initialPage={initialPage} source={httpCatalogText} />
}
