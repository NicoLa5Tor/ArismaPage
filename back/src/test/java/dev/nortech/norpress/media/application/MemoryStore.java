package dev.nortech.norpress.media.application;
import dev.nortech.norpress.shared.domain.NotFound;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** An object storage in memory, for tests. `refuseDelete` plays a bucket lock; `broken` plays wrong keys. */
public class MemoryStore implements ObjectStore {
    public final Map<String, StoredObject> files = java.util.Collections.synchronizedSortedMap(new TreeMap<>());
    public final Set<String> refuseDelete = new HashSet<>();
    public boolean broken;

    public void put(String key, byte[] bytes, String contentType) { check(); files.put(key, new StoredObject(bytes.clone(), contentType)); }
    public void putFile(String key, Path file, String contentType) {
        try { put(key, Files.readAllBytes(file), contentType); } catch (IOException e) { throw new UncheckedIOException(e); }
    }
    public StoredObject get(String key) { check(); var f = files.get(key); if (f == null) throw new NotFound("no está"); return f; }
    public void delete(String key) { check(); if (refuseDelete.contains(key)) throw new IllegalStateException("AccessDenied: object locked"); files.remove(key); }
    public List<Entry> list(String prefix) { check(); return files.entrySet().stream().filter(e -> e.getKey().startsWith(prefix)).map(e -> new Entry(e.getKey(), e.getValue().bytes().length)).toList(); }
    private void check() { if (broken) throw new IllegalStateException("403 Access Denied"); }
}
