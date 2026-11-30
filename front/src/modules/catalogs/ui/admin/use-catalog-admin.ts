import { usePort } from "../../../shared/ui/ports"
import type { CatalogAdminPort } from "../../application/catalog-admin-port"

export const useCatalogAdmin = () => usePort<CatalogAdminPort>("catalogs")
