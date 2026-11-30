import type { AdminCatalog, CatalogInfo } from "../domain/admin-catalog"

/** The panel's access to the store's catalogs: create them, edit them, their cover and the PDF that becomes their pages. */
export interface CatalogAdminPort {
  list(): Promise<AdminCatalog[]>
  /** A new catalog, last on the shelf; it shows in the store once its PDF is ready. */
  create(info: CatalogInfo, csrf: string): Promise<AdminCatalog>
  update(slug: string, info: CatalogInfo, csrf: string): Promise<AdminCatalog>
  uploadCover(slug: string, file: Blob, csrf: string): Promise<AdminCatalog>
  /** Stores the PDF and starts turning it into the catalog's pages; answers with the catalog marked as processing. */
  uploadPdf(slug: string, file: Blob, csrf: string): Promise<AdminCatalog>
  remove(slug: string, csrf: string): Promise<void>
  /** Where the panel opens the catalog's PDF and shows its cover. */
  pdfHref(catalog: AdminCatalog): string | null
  coverSrc(catalog: AdminCatalog): string | null
}
