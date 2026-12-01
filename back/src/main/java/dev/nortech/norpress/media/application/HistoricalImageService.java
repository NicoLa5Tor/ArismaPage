package dev.nortech.norpress.media.application;
import dev.nortech.norpress.media.domain.ImageFile;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Brings the product photos that still load from the store's previous site (imported with their original address)
 * into the store's own storage, under the same key an upload gets. A photo that cannot be brought stays as it was, still
 * shown from its original address, and is listed so it can be replaced by hand. Running it again only takes what is
 * missing.
 */
@ApplicationScoped
public class HistoricalImageService {
    private static final Logger LOG = Logger.getLogger(HistoricalImageService.class.getName());
    /** Downloads at the same time: enough to finish in minutes, few enough not to overload the old site. */
    static final int AT_ONCE = 4;
    static final int SHOWN_FAILURES = 200;

    public record Failure(UUID productId, String productTitle, String url, String reason) {}
    /** How the last run goes: photos to bring, brought, failed (the first ones, for the panel). */
    public record Run(boolean running, int total, int brought, int failedCount, List<Failure> failed, Instant startedAt, Instant finishedAt) {
        static final Run NONE = new Run(false, 0, 0, 0, List.of(), null, null);
    }
    /** What the panel shows: photos still on the previous site, and the last run. */
    public record Status(int pending, Run run) {}

    @Inject HistoricalImages.Repository images;
    @Inject HistoricalImages.Downloader downloader;
    @Inject ObjectStore storage;
    Clock clock = Clock.systemUTC();
    private volatile Run run = Run.NONE;

    public Status status() { return new Status(images.count(), run); }

    public synchronized Status start() {
        if (run.running()) return status();
        var pending = images.all();
        if (pending.isEmpty()) throw new IllegalArgumentException("Todas las fotos ya están en el almacenamiento de la tienda");
        run = new Run(true, pending.size(), 0, 0, List.of(), clock.instant(), null);
        Thread.ofVirtual().name("fotos-del-sitio-anterior").start(() -> bring(pending));
        return status();
    }

    /** Each photo on its own virtual thread, at most AT_ONCE downloading at a time. */
    void bring(List<HistoricalImages.Pending> pending) {
        var started = run.startedAt();
        var failures = Collections.synchronizedList(new ArrayList<Failure>());
        var brought = new java.util.concurrent.atomic.AtomicInteger();
        var turns = new Semaphore(AT_ONCE);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var p : pending) pool.submit(() -> {
                try {
                    turns.acquire();
                    try { one(p); brought.incrementAndGet(); }
                    catch (RuntimeException e) { failures.add(new Failure(p.productId(), p.productTitle(), p.url(), reason(e))); }
                    finally { turns.release(); }
                } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                synchronized (this) { run = progress(pending.size(), brought.get(), failures, started, null); }
            });
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "La importación de fotos se detuvo", e);
        }
        run = progress(pending.size(), brought.get(), failures, started, clock.instant());
    }
    private static Run progress(int total, int brought, List<Failure> failures, Instant started, Instant finished) {
        List<Failure> shown;
        synchronized (failures) { shown = List.copyOf(failures.subList(0, Math.min(failures.size(), SHOWN_FAILURES))); }
        return new Run(finished == null, total, brought, failures.size(), shown, started, finished);
    }

    /** Downloads, checks it really is an image, stores it, and only then points the photo at it. */
    void one(HistoricalImages.Pending p) {
        var file = ImageFile.historical(downloader.fetch(p.url(), ImageFile.MAX_HISTORICAL_BYTES));
        String key = "products/" + p.productId() + "/" + p.imageId();
        storage.put(key, file.bytes(), file.contentType());
        if (!images.attach(p.imageId(), key, file.contentType(), file.size())) {
            // it got a file of its own meanwhile (or was deleted): this copy is not used
            try { storage.delete(key); } catch (RuntimeException ignored) { }
        }
    }
    private static String reason(RuntimeException e) {
        String m = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
        return m.length() > 200 ? m.substring(0, 200) : m;
    }
}
