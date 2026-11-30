package dev.nortech.norpress.catalogs.adapter;
import dev.nortech.norpress.catalogs.application.CatalogBookPorts.*;
import dev.nortech.norpress.catalogs.domain.CatalogInfo;
import dev.nortech.norpress.shared.adapter.Jdbc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import javax.sql.DataSource;
import java.time.Instant;
import java.util.*;

@ApplicationScoped
public class PostgresCatalogBooks implements CatalogBookRepository {
    private static final String BOOK = "SELECT slug, title, short, summary, ratio, pdf_object_key, pdf_bytes, cover_key, updated_at, processing, processing_key, processing_error FROM catalog_book";
    private static final String PAGE = "SELECT id, image_key, thumb_key, updated_at FROM catalog_book_page";
    @Inject DataSource db;

    public List<Book> books() { return Jdbc.with(db, c -> Jdbc.list(c, BOOK + " ORDER BY position, slug")).stream().map(this::book).toList(); }
    public Optional<Book> book(String slug) { return Jdbc.with(db, c -> Jdbc.one(c, BOOK + " WHERE slug=?", slug)).map(this::book); }
    public List<Page> pages(String slug) { return Jdbc.with(db, c -> Jdbc.list(c, PAGE + " WHERE slug=? ORDER BY position", slug)).stream().map(this::page).toList(); }
    public Optional<Page> page(UUID id) { return Jdbc.with(db, c -> Jdbc.one(c, PAGE + " WHERE id=?", id)).map(this::page); }

    public boolean exists(String slug) { return Jdbc.with(db, c -> Jdbc.one(c, "SELECT 1 AS x FROM catalog_book WHERE slug=?", slug)).isPresent(); }
    public void create(String slug, CatalogInfo info) {
        Jdbc.with(db, c -> Jdbc.update(c, "INSERT INTO catalog_book(slug, title, short, summary, position) VALUES (?,?,?,?,(SELECT coalesce(max(position), -1) + 1 FROM catalog_book))",
            slug, info.title(), info.shortTitle(), info.summary()));
    }
    public boolean update(String slug, CatalogInfo info) {
        return Jdbc.with(db, c -> Jdbc.update(c, "UPDATE catalog_book SET title=?, short=?, summary=?, updated_at=now() WHERE slug=?", info.title(), info.shortTitle(), info.summary(), slug) > 0);
    }
    public Optional<String> setCover(String slug, String coverKey) {
        return Jdbc.with(db, c -> {
            var old = Jdbc.one(c, "SELECT cover_key FROM catalog_book WHERE slug=? FOR UPDATE", slug).map(r -> (String) r.get("coverKey"));
            Jdbc.update(c, "UPDATE catalog_book SET cover_key=?, updated_at=now() WHERE slug=?", coverKey, slug);
            return old;
        });
    }
    public List<String> delete(String slug) {
        return Jdbc.with(db, c -> {
            var keys = new ArrayList<String>();
            for (var row : Jdbc.list(c, "SELECT image_key, thumb_key FROM catalog_book_page WHERE slug=?", slug)) { keys.add((String) row.get("imageKey")); keys.add((String) row.get("thumbKey")); }
            Jdbc.one(c, "SELECT pdf_object_key, cover_key, processing_key FROM catalog_book WHERE slug=? FOR UPDATE", slug).ifPresent(r -> {
                keys.add((String) r.get("pdfObjectKey")); keys.add((String) r.get("coverKey")); keys.add((String) r.get("processingKey"));
            });
            Jdbc.update(c, "DELETE FROM catalog_book WHERE slug=?", slug);  // its pages go with it
            return keys;
        });
    }

    public void startProcessing(String slug, String pdfKey) {
        // a PDF still being processed is replaced by this one; its files are dropped when its job notices
        Jdbc.with(db, c -> Jdbc.update(c, "UPDATE catalog_book SET processing='processing', processing_key=?, processing_error=NULL WHERE slug=?", pdfKey, slug));
    }
    public boolean failProcessing(String slug, String pdfKey, String error) {
        return Jdbc.with(db, c -> Jdbc.update(c, "UPDATE catalog_book SET processing='failed', processing_key=NULL, processing_error=? WHERE slug=? AND processing_key=?", error, slug, pdfKey) > 0);
    }

    public Optional<List<String>> replacePages(String slug, String pdfKey, long pdfBytes, double ratio, List<NewPage> pages) {
        return Jdbc.with(db, c -> {
            var book = Jdbc.one(c, "SELECT pdf_object_key FROM catalog_book WHERE slug=? AND processing='processing' AND processing_key=? FOR UPDATE", slug, pdfKey);
            if (book.isEmpty()) return Optional.<List<String>>empty();
            var unused = new ArrayList<String>();
            for (var row : Jdbc.list(c, "SELECT image_key, thumb_key FROM catalog_book_page WHERE slug=?", slug)) {
                unused.add((String) row.get("imageKey"));
                unused.add((String) row.get("thumbKey"));
            }
            if (book.get().get("pdfObjectKey") != null) unused.add((String) book.get().get("pdfObjectKey"));
            Jdbc.update(c, "DELETE FROM catalog_book_page WHERE slug=?", slug);
            for (int i = 0; i < pages.size(); i++)
                Jdbc.update(c, "INSERT INTO catalog_book_page(id, slug, position, image_key, thumb_key) VALUES (?,?,?,?,?)", UUID.randomUUID(), slug, i + 1, pages.get(i).imageKey(), pages.get(i).thumbKey());
            Jdbc.update(c, "UPDATE catalog_book SET pdf_object_key=?, pdf_bytes=?, ratio=?, processing='ready', processing_key=NULL, processing_error=NULL, updated_at=now() WHERE slug=?",
                pdfKey, pdfBytes, ratio, slug);
            return Optional.of((List<String>) unused);
        });
    }

    private Book book(Map<String, Object> r) {
        return new Book((String) r.get("slug"), (String) r.get("title"), (String) r.get("short"), (String) r.get("summary"),
            r.get("ratio") == null ? null : ((Number) r.get("ratio")).doubleValue(), (String) r.get("pdfObjectKey"),
            r.get("pdfBytes") == null ? null : ((Number) r.get("pdfBytes")).longValue(), (String) r.get("coverKey"), (Instant) r.get("updatedAt"),
            Processing.valueOf(((String) r.get("processing")).toUpperCase(Locale.ROOT)), (String) r.get("processingKey"), (String) r.get("processingError"));
    }
    private Page page(Map<String, Object> r) {
        return new Page((UUID) r.get("id"), (String) r.get("imageKey"), (String) r.get("thumbKey"), (Instant) r.get("updatedAt"));
    }
}
