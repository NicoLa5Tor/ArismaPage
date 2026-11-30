import Link from "next/link"
import { ArrowLeft, DownloadSimple } from "@phosphor-icons/react/ssr"
import { type Catalog, megabytes, pageSrc } from "../domain/catalog"
import { QuoteCta } from "./quote-cta"
import { ScrollToPage } from "./scroll-to-page"
import { ZoomControls } from "./zoom-controls"

/** A catalog, simply: its pages one under another, to download it as PDF or to ask for a quote. */
export function CatalogPages({ catalog, initialPage }: { catalog: Catalog; initialPage: number }) {
  return (
    <>
      <header className="reader-top">
        <Link href="/catalogos" className="reader-back"><ArrowLeft size={20} weight="bold" aria-hidden="true" /><span>Catálogos</span></Link>
        <h1 className="reader-title">{catalog.title}</h1>
        {catalog.pdfUrl && (
          <a className="reader-download" href={catalog.pdfUrl} target="_blank" rel="noopener noreferrer" aria-label={`Descargar el PDF${catalog.pdfBytes ? `, ${megabytes(catalog.pdfBytes)}` : ""}`}>
            <DownloadSimple size={20} weight="bold" aria-hidden="true" /><span>Descargar PDF</span>
          </a>
        )}
        <span className="reader-quote"><QuoteCta catalog={catalog.title}>Cotizar</QuoteCta></span>
      </header>
      <div className="read-box">
      <ol id="paginas" className="read-list">
        {catalog.sheets.map((sheet, at) => {
          const n = at + 1
          return (
            <li key={sheet.id} id={`pagina-${n}`} className="read-page" style={{ aspectRatio: `1 / ${catalog.ratio}` }}>
              <img src={pageSrc(catalog, n)} alt={`Página ${n} de ${catalog.sheets.length}`} width={1000} height={Math.round(1000 * catalog.ratio)} loading={at < 2 ? "eager" : "lazy"} decoding="async" />
            </li>
          )
        })}
      </ol>
      </div>
      <ZoomControls listId="paginas" />
      {initialPage > 1 && <ScrollToPage page={initialPage} />}
    </>
  )
}
