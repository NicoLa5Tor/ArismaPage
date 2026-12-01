package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import java.nio.file.Path;
import java.util.List;

/**
 * The storage every module writes to and reads from: the store's cloud storage (R2) once its files were moved there,
 * else the server's own. The modules never know which one it is. What is read stays in a memory cache
 * (NORPRESS_FILES_CACHE_MB, 512 by default), so a file read often is not asked to the storage every time; writing or
 * deleting a file drops its cached copy, and switching storage empties the cache.
 */
@ApplicationScoped
public class S3ObjectStore implements ObjectStore {
    @Inject StorageBackends backends;
    @ConfigProperty(name = "norpress.files.cache-mb", defaultValue = "512") long cacheMb;
    FileCache cache;
    private volatile Boolean wasCloud;

    @PostConstruct void init() { cache = new FileCache(cacheMb * 1024 * 1024); }

    private ObjectStore target() {
        boolean cloud = backends.cloudActive();
        if (wasCloud != null && wasCloud != cloud) cache.clear();
        wasCloud = cloud;
        return cloud ? backends.cloud().orElseThrow() : backends.server();
    }

    public void put(String key, byte[] bytes, String contentType) { cache.forget(key); target().put(key, bytes, contentType); cache.forget(key); }
    public void putFile(String key, Path file, String contentType) { cache.forget(key); target().putFile(key, file, contentType); cache.forget(key); }
    public StoredObject get(String key) {
        var store = target();
        var cached = cache.get(key);
        if (cached != null) return cached;
        var file = store.get(key);
        cache.keep(key, file);
        return file;
    }
    public void delete(String key) { cache.forget(key); target().delete(key); cache.forget(key); }
    public List<Entry> list(String prefix) { return target().list(prefix); }
}
