package dev.nortech.norpress.media.application;
import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Bringing the photos that still load from the previous site into the store's storage. */
class HistoricalImageServiceTest {
    static final byte[] PNG = {(byte) 137, 80, 78, 71, 13, 10, 26, 10, 0, 0};
    static final byte[] JPEG = {(byte) 255, (byte) 216, (byte) 255, 0, 1};

    static class Repo implements HistoricalImages.Repository {
        // photos are brought several at a time: the fake must take writes from several threads
        final Map<UUID, HistoricalImages.Pending> pending = java.util.Collections.synchronizedMap(new LinkedHashMap<>()); final Map<UUID, String> attached = new java.util.concurrent.ConcurrentHashMap<>();
        public int count() { return pending.size(); }
        public List<HistoricalImages.Pending> all() { return List.copyOf(pending.values()); }
        public boolean attach(UUID imageId, String key, String type, int size) { if (pending.remove(imageId) == null) return false; attached.put(imageId, key + "|" + type + "|" + size); return true; }
    }
    final Map<String, byte[]> web = new HashMap<>();
    Repo repo; MemoryStore storage; HistoricalImageService service;
    @BeforeEach void setUp() {
        repo = new Repo(); storage = new MemoryStore(); service = new HistoricalImageService(); service.images = repo; service.storage = storage;
        service.downloader = (url, max) -> { var b = web.get(url); if (b == null) throw new IllegalArgumentException("El sitio anterior respondió 404"); return b; };
    }
    HistoricalImages.Pending photo(String url) { var p = new HistoricalImages.Pending(UUID.randomUUID(), UUID.randomUUID(), "Ábaco", url); repo.pending.put(p.imageId(), p); return p; }

    @Test void bringsEachPhotoUnderTheKeyAnUploadGets() {
        var a = photo("https://arisma.com.co/wp-content/a.png"); web.put(a.url(), PNG);
        var b = photo("https://arisma.com.co/wp-content/b.jpg"); web.put(b.url(), JPEG);
        service.bring(repo.all());
        assertArrayEquals(PNG, storage.get("products/" + a.productId() + "/" + a.imageId()).bytes());
        assertEquals("products/" + b.productId() + "/" + b.imageId() + "|image/jpeg|5", repo.attached.get(b.imageId()));
        var run = service.status().run();
        assertFalse(run.running());
        assertEquals(2, run.brought());
        assertEquals(0, service.status().pending());
    }
    @Test void whatCannotBeBroughtStaysAsItWasAndIsListed() {
        var gone = photo("https://arisma.com.co/wp-content/borrada.png");
        var notImage = photo("https://arisma.com.co/wp-content/pagina.html"); web.put(notImage.url(), "<html>".getBytes());
        var ok = photo("https://arisma.com.co/wp-content/bien.png"); web.put(ok.url(), PNG);
        service.bring(repo.all());
        var run = service.status().run();
        assertEquals(1, run.brought());
        assertEquals(2, run.failedCount());
        assertTrue(run.failed().stream().anyMatch(f -> f.reason().contains("404")));
        assertTrue(run.failed().stream().anyMatch(f -> f.reason().contains("JPEG")));
        assertEquals(2, service.status().pending(), "they still show from their original address");
        assertEquals(1, storage.files.size(), "nothing stored for the ones that failed");
    }
    @Test void aPhotoThatGotItsOwnFileMeanwhileKeepsIt() {
        var p = photo("https://arisma.com.co/wp-content/a.png"); web.put(p.url(), PNG);
        var list = repo.all();
        repo.pending.clear();   // someone uploaded a file for it while this ran
        service.bring(list);
        assertTrue(storage.files.isEmpty(), "the copy is not left behind");
    }
    @Test void nothingToBringIsSaid() {
        assertThrows(IllegalArgumentException.class, () -> service.start());
    }
}
