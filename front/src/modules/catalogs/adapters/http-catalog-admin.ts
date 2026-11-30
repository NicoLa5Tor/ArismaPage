import type { CatalogAdminPort } from "../application/catalog-admin-port"
import { json, request, seg } from "../../shared/adapters/http-client"

const upload = (path: string, file: Blob, type: string, csrf: string) =>
  request<never>(path, { method: "PUT", headers: { "Content-Type": type, "X-CSRF-Token": csrf }, body: file })

export const httpCatalogAdmin: CatalogAdminPort = {
  list: () => request("/catalogs"),
  create: (info, csrf) => request("/catalogs", json("POST", info, csrf)),
  update: (slug, info, csrf) => request(`/catalogs/${seg(slug)}`, json("PUT", info, csrf)),
  uploadCover: (slug, file, csrf) => upload(`/catalogs/${seg(slug)}/cover`, file, file.type || "application/octet-stream", csrf),
  uploadPdf: (slug, file, csrf) => upload(`/catalogs/${seg(slug)}/pdf`, file, "application/pdf", csrf),
  remove: (slug, csrf) => request(`/catalogs/${seg(slug)}`, { method: "DELETE", headers: { "X-CSRF-Token": csrf } }),
  pdfHref: (catalog) => (catalog.hasPdf ? `/api/catalogos/${seg(catalog.slug)}/pdf?v=${catalog.v}` : null),
  coverSrc: (catalog) => (catalog.hasCover ? `/api/catalogos/${seg(catalog.slug)}/cover?v=${catalog.v}` : null),
}
