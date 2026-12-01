package dev.nortech.norpress.media.adapter;
import static org.junit.jupiter.api.Assertions.*;
import dev.nortech.norpress.media.application.MemoryStore;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The memory cache in front of the storage: read once, dropped on write or delete, bounded, never the backups. */
class S3ObjectStoreCacheTest {
    /** A storage that counts how many times each file is read from it. */
    static class Counting extends MemoryStore {
        int reads;
        @Override public StoredObject get(String key) { reads++; return super.get(key); }
    }
    static class Backends implements StorageBackends {
        final Counting server = new Counting(), cloud = new Counting(); boolean cloudActive;
        public ObjectStore server() { return server; }
        public boolean serverConfigured() { return true; }
        public Optional<ObjectStore> cloud() { return Optional.of(cloud); }
        public ObjectStore open(Cloud c) { return cloud; }
        public boolean cloudActive() { return cloudActive; }
        public void refresh() { }
    }

    Backends backends; S3ObjectStore store;
    @BeforeEach void setUp() { backends = new Backends(); store = new S3ObjectStore(); store.backends = backends; store.cacheMb = 1; store.init(); }

    @Test void aFileReadOftenIsReadFromTheStorageOnce() {
        backends.server.put("products/a/1", new byte[]{1, 2, 3}, "image/webp");
        for (int i = 0; i < 5; i++) assertArrayEquals(new byte[]{1, 2, 3}, store.get("products/a/1").bytes());
        assertEquals(1, backends.server.reads);
    }
    @Test void writingOrDeletingDropsTheCachedCopy() {
        store.put("invoices/f.pdf", new byte[]{1}, "application/pdf");
        store.get("invoices/f.pdf");
        store.put("invoices/f.pdf", new byte[]{2}, "application/pdf");
        assertArrayEquals(new byte[]{2}, store.get("invoices/f.pdf").bytes(), "never an old copy");
        store.delete("invoices/f.pdf");
        assertThrows(dev.nortech.norpress.shared.domain.NotFound.class, () -> store.get("invoices/f.pdf"));
    }
    @Test void theCacheKeepsToItsSizeDroppingWhatNobodyAskedForLongest() {
        byte[] big = new byte[400 * 1024];
        for (String k : new String[]{"a", "b", "c"}) backends.server.put(k, big, "image/png");
        store.get("a"); store.get("b"); store.get("a"); store.get("c");   // 1 MB holds two: "b" is the oldest asked
        assertTrue(store.cache.size() <= 1024 * 1024);
        int before = backends.server.reads;
        store.get("a"); store.get("c");
        assertEquals(before, backends.server.reads, "a and c stayed");
        store.get("b");
        assertEquals(before + 1, backends.server.reads, "b had to be read again");
    }
    @Test void backupsAreNeverKept() {
        backends.server.put("respaldos/frecuentes/x.dump.enc", new byte[]{1}, "application/octet-stream");
        store.get("respaldos/frecuentes/x.dump.enc"); store.get("respaldos/frecuentes/x.dump.enc");
        assertEquals(2, backends.server.reads);
    }
    @Test void switchingToTheCloudEmptiesTheCache() {
        backends.server.put("products/a/1", new byte[]{1}, "image/webp");
        backends.cloud.put("products/a/1", new byte[]{1}, "image/webp");
        store.get("products/a/1");
        backends.cloudActive = true;
        store.get("products/a/1");
        assertEquals(1, backends.cloud.reads, "read again from where the files live now");
    }
}
