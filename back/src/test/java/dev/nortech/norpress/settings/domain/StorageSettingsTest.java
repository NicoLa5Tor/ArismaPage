package dev.nortech.norpress.settings.domain;
import static org.junit.jupiter.api.Assertions.*;
import java.util.Map;
import org.junit.jupiter.api.Test;

class StorageSettingsTest {
    @Test void anR2AccountIdBecomesItsAddress() {
        var s = new StorageSettings(" 0123456789ABCDEF0123456789abcdef ", "arisma-archivos", "AKIA123", false);
        assertEquals("https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com", s.endpoint());
        assertTrue(s.complete());
    }
    @Test void anyHttpsAddressIsKeptWithoutPathOrSlash() {
        assertEquals("https://s3.example.com", new StorageSettings("https://s3.example.com/algo/", "b-1", "K", false).endpoint());
        assertThrows(IllegalArgumentException.class, () -> new StorageSettings("http://minio:9000", "b-1", "K", false), "only https");
        assertEquals("http://127.0.0.1:19010", new StorageSettings("http://127.0.0.1:19010", "b-1", "K", false).endpoint(), "except on this machine");
        assertThrows(IllegalArgumentException.class, () -> new StorageSettings("mi cuenta", "b-1", "K", false));
    }
    @Test void bucketAndKeyIdAreChecked() {
        assertThrows(IllegalArgumentException.class, () -> new StorageSettings("", "Mi_Bucket", "K", false));
        assertThrows(IllegalArgumentException.class, () -> new StorageSettings("", "bucket", "con espacio", false));
        assertFalse(new StorageSettings("", "", "", false).complete());
    }
    @Test void roundTripsThroughTheStoredMap() {
        var s = new StorageSettings("0123456789abcdef0123456789abcdef", "arisma-archivos", "AKIA123", true);
        assertEquals(s, StorageSettings.fromMap(s.toMap()));
        assertEquals(StorageSettings.DEFAULT, StorageSettings.fromMap(Map.of("bucket", "MAL")), "a broken saved value falls back to none");
    }
}
