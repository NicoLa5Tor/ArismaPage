package dev.nortech.norpress.catalogs.application;
import dev.nortech.norpress.catalogs.application.CatalogBookPorts.*;
import dev.nortech.norpress.catalogs.domain.CatalogInfo;
import dev.nortech.norpress.catalogs.domain.CatalogSlug;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.domain.ImageFile;
import dev.nortech.norpress.shared.domain.NotFound;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.*;

/**
 * The store's catalogs. The panel creates them with a cover, and a catalog's pages come from the PDF uploaded for it: the
 * PDF becomes the pages the store shows (see CatalogPdfJob) and the file offered for download.
 */
@ApplicationScoped
public class CatalogBookService {
    public static final int MAX_PDF_BYTES = 60 * 1024 * 1024;
    @Inject CatalogBookRepository books;
    @Inject ObjectStore storage;
    @Inject CatalogPdfJob job;

    public enum Asset { P, T }

    /** Every catalog, in the order the store shows them; `published` leaves out those without pages yet. */
    public List<Map<String, Object>> list(boolean published) {
        var out = new ArrayList<Map<String, Object>>();
        for (var book : books.books()) {
            var view = view(book);
            if (!published || !((List<?>) view.get("sheets")).isEmpty()) out.add(view);
        }
        return out;
    }

    /** A catalog the store can show: it must have pages. */
    public Map<String, Object> published(String slug) {
        var view = view(book(slug));
        if (((List<?>) view.get("sheets")).isEmpty()) throw new NotFound("Catálogo no encontrado");
        return view;
    }

    /** A new catalog, last on the shelf; its address comes from the title. It shows in the store once its PDF is ready. */
    @Transactional
    public Map<String, Object> create(CatalogInfo info) {
        String slug = CatalogSlug.of(info.title(), books::exists);
        books.create(slug, info);
        return view(book(slug));
    }

    @Transactional
    public Map<String, Object> update(String slug, CatalogInfo info) {
        if (!books.update(slug, info)) throw new NotFound("Catálogo no encontrado");
        return view(book(slug));
    }

    /** The image shown as the book's cover on the shelf; it replaces the previous one. */
    public Map<String, Object> setCover(String slug, byte[] bytes) {
        book(slug);
        var file = ImageFile.of(bytes);
        String key = "catalogs/" + slug + "/cover/" + UUID.randomUUID();
        storage.put(key, file.bytes(), file.contentType());
        try { books.setCover(slug, key).ifPresent(old -> forget(List.of(old))); }
        catch (RuntimeException e) { forget(List.of(key)); throw e; }
        return view(book(slug));
    }

    public ObjectStore.StoredObject cover(String slug) {
        var book = book(slug);
        if (book.coverKey() == null) throw new NotFound("Este catálogo no tiene portada");
        return storage.get(book.coverKey());
    }

    /** Removes the catalog from the store with all its files. A PDF still being processed is dropped when it finishes. */
    public void delete(String slug) {
        book(slug);
        forget(books.delete(slug));
    }

    /**
     * Stores a new PDF for the catalog and starts turning it into pages. The store keeps showing the current pages until
     * the new ones are ready; a later upload replaces one still in progress.
     */
    public Map<String, Object> uploadPdf(String slug, byte[] bytes) {
        book(slug);
        if (bytes == null || bytes.length == 0) throw new IllegalArgumentException("El archivo está vacío");
        if (bytes.length > MAX_PDF_BYTES) throw new IllegalArgumentException("El PDF debe pesar máximo " + MAX_PDF_BYTES / 1024 / 1024 + " MB");
        if (bytes.length < 5 || bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-') throw new IllegalArgumentException("Sube un archivo PDF");
        String key = "catalogs/" + slug + "/pdf/" + UUID.randomUUID() + ".pdf";
        storage.put(key, bytes, "application/pdf");
        books.startProcessing(slug, key);
        job.start(slug, key, bytes);
        return view(book(slug));
    }

    /** The pages made from the PDF take the place of the current ones (unless a newer PDF was uploaded meanwhile). */
    @Transactional
    public boolean finish(String slug, String pdfKey, long pdfBytes, double ratio, List<NewPage> pages) {
        var unused = books.replacePages(slug, pdfKey, pdfBytes, ratio, pages);
        unused.ifPresent(this::forget);
        return unused.isPresent();
    }

    public boolean fail(String slug, String pdfKey, String error) { return books.failProcessing(slug, pdfKey, error); }

    public ObjectStore.StoredObject pdf(String slug) {
        var book = book(slug);
        if (book.pdfObjectKey() == null) throw new NotFound("Este catálogo no tiene PDF todavía");
        return storage.get(book.pdfObjectKey());
    }

    public ObjectStore.StoredObject asset(UUID pageId, Asset asset) {
        var page = books.page(pageId).orElseThrow(() -> new NotFound("Hoja no encontrada"));
        return storage.get(asset == Asset.P ? page.imageKey() : page.thumbKey());
    }

    void forget(List<String> keys) {
        for (var key : keys) if (key != null) try { storage.delete(key); } catch (RuntimeException ignored) { /* an orphan file is harmless */ }
    }

    private Map<String, Object> view(Book book) {
        var out = new LinkedHashMap<String, Object>();
        out.put("slug", book.slug());
        out.put("title", book.title());
        out.put("short", book.shortTitle());
        out.put("summary", book.summary());
        out.put("ratio", book.ratio());
        out.put("pdfBytes", book.pdfBytes());
        out.put("hasPdf", book.pdfObjectKey() != null);
        out.put("hasCover", book.coverKey() != null);
        out.put("v", book.updatedAt().toEpochMilli());
        out.put("processing", book.processing().name().toLowerCase(Locale.ROOT));
        if (book.processingError() != null) out.put("processingError", book.processingError());
        var sheets = new ArrayList<Map<String, Object>>();
        for (var page : books.pages(book.slug())) sheets.add(Map.of("id", page.id(), "v", page.updatedAt().toEpochMilli()));
        out.put("sheets", sheets);
        return out;
    }
    private Book book(String slug) { return books.book(slug).orElseThrow(() -> new NotFound("Catálogo no encontrado")); }
}
