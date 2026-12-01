package dev.nortech.norpress.media.application;
import static org.junit.jupiter.api.Assertions.*;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.StorageSettings;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Saving the store's cloud storage only when it works, and moving every file there before switching. */
class StorageServiceTest {
    static final String ACCOUNT = "0123456789abcdef0123456789abcdef";

    static class Settings extends StoreSettingsService {
        StorageSettings storage = StorageSettings.DEFAULT; String secret;
        @Override public StorageSettings storage() { return storage; }
        @Override public String storageSecret() { return secret; }
        @Override public StorageSettings saveStorage(StorageSettings value, String newSecret, UUID actor) { storage = value; if (newSecret != null) secret = newSecret; return value; }
    }
    /** The server's storage and the cloud one, both in memory; `opened` is what the details typed in the panel reach. */
    static class Backends implements StorageBackends {
        final MemoryStore server = new MemoryStore(), cloud = new MemoryStore(); final Settings settings; Cloud lastOpened;
        Backends(Settings settings) { this.settings = settings; }
        public ObjectStore server() { return server; }
        public boolean serverConfigured() { return true; }
        public Optional<ObjectStore> cloud() { return settings.storage.complete() && settings.secret != null ? Optional.of(cloud) : Optional.empty(); }
        public ObjectStore open(Cloud c) { lastOpened = c; return cloud; }
        public boolean cloudActive() { return settings.storage.active() && cloud().isPresent(); }
        public void refresh() { }
    }

    Settings settings; Backends backends; StorageService service;
    @BeforeEach void setUp() { settings = new Settings(); backends = new Backends(settings); service = new StorageService(); service.settings = settings; service.backends = backends; }

    @Test void detailsThatCannotWriteAreNotSaved() {
        backends.cloud.broken = true;
        var e = assertThrows(IllegalArgumentException.class, () -> service.save(ACCOUNT, "arisma-archivos", "AKIA1", "secreto", null));
        assertTrue(e.getMessage().contains("permiso"), e.getMessage());
        assertFalse(settings.storage.complete());
        assertNull(settings.secret);
    }
    @Test void workingDetailsAreSavedAndTheProbeIsGone() {
        var status = service.save(ACCOUNT, "arisma-archivos", "AKIA1", " secreto ", null);
        assertTrue(status.secretStored());
        assertEquals("secreto", settings.secret);
        assertEquals("https://" + ACCOUNT + ".r2.cloudflarestorage.com", backends.lastOpened.endpoint());
        assertTrue(backends.cloud.files.isEmpty(), "the test file is deleted");
        assertFalse(status.settings().active(), "saving does not switch the store yet");
        // a blank secret keeps the stored one
        service.save(ACCOUNT, "arisma-archivos", "AKIA2", "", null);
        assertEquals("secreto", backends.lastOpened.secret());
        assertEquals("AKIA2", settings.storage.accessKeyId());
    }
    @Test void copiesEveryFileThenSwitches() {
        service.save(ACCOUNT, "arisma-archivos", "AKIA1", "secreto", null);
        backends.server.put("products/a/1.webp", new byte[]{1, 2, 3}, "image/webp");
        backends.server.put("catalogs/x.pdf", new byte[]{4, 5}, "application/pdf");
        backends.cloud.put("catalogs/x.pdf", new byte[]{9}, "application/pdf");  // a stale copy of another size
        service.run(backends.server, backends.cloud);
        var copy = service.status().copy();
        assertTrue(copy.done(), String.valueOf(copy.error()));
        assertEquals(2, copy.total());
        assertArrayEquals(new byte[]{4, 5}, backends.cloud.get("catalogs/x.pdf").bytes());
        assertEquals("image/webp", backends.cloud.get("products/a/1.webp").contentType());
        assertTrue(settings.storage.active(), "the store now uses its cloud storage");
        assertEquals(2, backends.server.files.size(), "the server's files stay as a copy");
    }
    @Test void aFailedCopyDoesNotSwitch() {
        service.save(ACCOUNT, "arisma-archivos", "AKIA1", "secreto", null);
        backends.server.put("products/a/1.webp", new byte[]{1}, "image/webp");
        backends.cloud.broken = true;
        service.run(backends.server, backends.cloud);
        var copy = service.status().copy();
        assertFalse(copy.done());
        assertNotNull(copy.error());
        assertFalse(settings.storage.active());
    }
    @Test void onceInUseTheBucketCannotChangeFromThePanel() {
        service.save(ACCOUNT, "arisma-archivos", "AKIA1", "secreto", null);
        settings.storage = settings.storage.activated(true);
        assertThrows(IllegalArgumentException.class, () -> service.save(ACCOUNT, "otro-bucket", "AKIA1", "", null));
        assertDoesNotThrow(() -> service.save(ACCOUNT, "arisma-archivos", "AKIA9", "nuevo", null), "new keys for the same bucket are fine");
    }
}
