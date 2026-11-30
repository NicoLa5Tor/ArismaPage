package dev.nortech.norpress.catalogs.application;
import dev.nortech.norpress.catalogs.application.CatalogBookPorts.*;
import dev.nortech.norpress.media.application.ObjectStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.*;
import java.util.logging.Level;
import java.util.logging.Logger;
import org.eclipse.microprofile.context.ManagedExecutor;

/** Turns an uploaded catalog PDF into the book's pages, in the background: a big PDF takes a minute or two. */
@ApplicationScoped
public class CatalogPdfJob {
    /** Width in px of a page image (sharp enough for the reader's zoom) and of its thumbnail. */
    static final int PAGE_WIDTH = 1600, THUMB_WIDTH = 200;
    private static final Logger LOG = Logger.getLogger(CatalogPdfJob.class.getName());
    @Inject ManagedExecutor executor;
    @Inject PdfPages pdfs;
    @Inject ObjectStore storage;
    @Inject CatalogBookService catalogs;

    public void start(String slug, String pdfKey, byte[] pdf) { executor.runAsync(() -> run(slug, pdfKey, pdf)); }

    void run(String slug, String pdfKey, byte[] pdf) {
        var stored = new ArrayList<String>();
        try {
            double ratio = pdfs.ratio(pdf);
            var pages = new ArrayList<NewPage>();
            String folder = "catalogs/" + slug + "/pages/" + UUID.randomUUID() + "/";
            pdfs.render(pdf, PAGE_WIDTH, THUMB_WIDTH, (index, page) -> {
                String n = String.format("%03d", index + 1);
                String image = folder + "p-" + n, thumb = folder + "t-" + n;
                storage.put(image, page.image(), page.contentType()); stored.add(image);
                storage.put(thumb, page.thumb(), page.contentType()); stored.add(thumb);
                pages.add(new NewPage(image, thumb));
            });
            if (pages.isEmpty()) throw new IllegalArgumentException("El PDF no tiene páginas");
            if (!catalogs.finish(slug, pdfKey, pdf.length, ratio, pages)) { stored.add(pdfKey); catalogs.forget(stored); }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "No se pudo convertir el PDF del catálogo " + slug, e);
            stored.add(pdfKey);
            catalogs.forget(stored);
            String reason = e instanceof IllegalArgumentException ? e.getMessage() : "No se pudo leer el PDF. Revisa que abra bien y vuelve a subirlo.";
            catalogs.fail(slug, pdfKey, reason);
        }
    }
}
