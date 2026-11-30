import { CaretDown } from "@phosphor-icons/react/ssr"
import { StoreHeader } from "../../storefront/ui/store-header"
import type { Catalog } from "../domain/catalog"
import { CatalogsShelf } from "./catalogs-shelf"
import { QuoteCta } from "./quote-cta"

const QUESTIONS = [
  { q: "¿Puedo descargar el catálogo?", a: "Sí. Cada catálogo tiene un botón para descargar el PDF, por si prefieres leerlo sin conexión." },
  { q: "¿Funciona en el celular?", a: "Sí. Las páginas se ven una debajo de otra y se amplían con los botones + y − o pellizcando la pantalla." },
  { q: "¿Los precios y las referencias están al día?", a: "Para confirmar precio y disponibilidad de una referencia, escríbenos y te cotizamos." },
  { q: "¿Cómo pido lo que vi?", a: "Copia el enlace de la página con el producto y envíanoslo por WhatsApp. Te respondemos con precio, existencias y envío." },
]

/**
 * The catalogs page. The books on the shelf are what the visitor came for, so they fill the first screen under a one line
 * title; the questions and the way to ask for a quote stay below, in little space.
 */
export function CatalogsHome({ catalogs }: { catalogs: Catalog[] }) {
  return (
    <main id="contenido" className="storefront catalog">
      <StoreHeader />
      {catalogs.length > 0 ? (
        <CatalogsShelf catalogs={catalogs} heading="Catálogos de Arisma" subheading={`${catalogs.length} ${catalogs.length === 1 ? "catálogo" : "catálogos"} · elige uno para verlo`} />
      ) : (
        <>
          <h1 className="catalogs-empty-title">Catálogos de Arisma</h1>
          <p className="catalogs-empty">Los catálogos no están disponibles por ahora. Escríbenos por WhatsApp y te los enviamos.</p>
        </>
      )}

      <section className="catalogs-section" aria-labelledby="catalogs-faq">
        <h2 id="catalogs-faq">Preguntas frecuentes</h2>
        <div className="catalogs-faq">
          {QUESTIONS.map((item) => (
            <details key={item.q}>
              <summary><span>{item.q}</span><CaretDown className="faq-caret" size={18} weight="bold" aria-hidden="true" /></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
        <div className="catalogs-quote">
          <p>¿Ya viste lo que necesitas? Te respondemos con precio, existencias y envío.</p>
          <QuoteCta>Cotizar por WhatsApp</QuoteCta>
        </div>
      </section>
    </main>
  )
}
