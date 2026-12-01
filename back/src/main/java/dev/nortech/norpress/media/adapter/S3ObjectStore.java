package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.file.Path;
import java.util.List;

/**
 * The storage every module writes to and reads from: the store's cloud storage (R2) once its files were moved there,
 * else the server's own. The modules never know which one it is.
 */
@ApplicationScoped
public class S3ObjectStore implements ObjectStore {
    @Inject StorageBackends backends;

    private ObjectStore target() { return backends.cloudActive() ? backends.cloud().orElseThrow() : backends.server(); }

    public void put(String key, byte[] bytes, String contentType) { target().put(key, bytes, contentType); }
    public void putFile(String key, Path file, String contentType) { target().putFile(key, file, contentType); }
    public StoredObject get(String key) { return target().get(key); }
    public void delete(String key) { target().delete(key); }
    public List<Entry> list(String prefix) { return target().list(prefix); }
}
