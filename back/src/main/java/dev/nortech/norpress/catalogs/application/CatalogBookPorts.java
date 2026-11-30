package dev.nortech.norpress.catalogs.application;
import dev.nortech.norpress.catalogs.domain.CatalogInfo;
import java.time.Instant;
import java.util.*;

/** Ports of the catalogs module (the store's PDF catalogs, shown as their pages). */
public final class CatalogBookPorts {
    private CatalogBookPorts() {}

    public enum Processing { READY, PROCESSING, FAILED }

    /** `ratio` is null until a PDF is uploaded. */
    public record Book(String slug, String title, String shortTitle, String summary, Double ratio, String pdfObjectKey, Long pdfBytes,
                       String coverKey, Instant updatedAt, Processing processing, String processingKey, String processingError) {}

    /** One page of a catalog: its image and its thumbnail, made from the uploaded PDF. */
    public record Page(UUID id, String imageKey, String thumbKey, Instant updatedAt) {}

    /** A page made from an uploaded PDF, before it is saved. */
    public record NewPage(String imageKey, String thumbKey) {}

    public interface CatalogBookRepository {
        List<Book> books();
        Optional<Book> book(String slug);
        /** Pages in reading order. */
        List<Page> pages(String slug);
        Optional<Page> page(UUID id);
        boolean exists(String slug);
        /** A new catalog, last on the shelf, still without PDF nor cover. */
        void create(String slug, CatalogInfo info);
        boolean update(String slug, CatalogInfo info);
        /** Answers the previous cover's file, if there was one. */
        Optional<String> setCover(String slug, String coverKey);
        /** Removes the catalog and its pages; answers every file it used (PDF, pages, cover, a PDF being processed). */
        List<String> delete(String slug);
        void startProcessing(String slug, String pdfKey);
        /** Only while `pdfKey` is still the PDF being processed (a newer upload wins); false otherwise. */
        boolean failProcessing(String slug, String pdfKey, String error);
        /**
         * Puts the new pages in place of the old ones and the PDF in place of the old one, only while `pdfKey` is still the
         * PDF being processed. Answers the files no longer used (old pages and PDF), or empty when a newer upload won.
         */
        Optional<List<String>> replacePages(String slug, String pdfKey, long pdfBytes, double ratio, List<NewPage> pages);
    }

    /** Turns a PDF into page images. */
    public interface PdfPages {
        record Rendered(byte[] image, byte[] thumb, String contentType) {}
        /** Height divided by width of the first page. */
        double ratio(byte[] pdf);
        /** Calls `sink` with each page in order (0 based). */
        void render(byte[] pdf, int width, int thumbWidth, PageSink sink);
        interface PageSink { void accept(int index, Rendered page); }
    }
}
