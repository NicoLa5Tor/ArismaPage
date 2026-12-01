package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.ObjectStore;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The files read lately, in memory, so the same photo, catalog or invoice is not read from the storage again and again.
 * Bounded by total size: when full, what nobody asked for the longest goes first. Big files and the database backups
 * are never kept. Whoever serves a private file (an invoice) checks the session or the key before asking for it.
 */
final class FileCache {
    static final long MAX_ONE = 20L * 1024 * 1024;
    static final String NEVER = "respaldos/";
    private final long maxBytes;
    private long bytes;
    private final LinkedHashMap<String, ObjectStore.StoredObject> files = new LinkedHashMap<>(256, 0.75f, true);

    FileCache(long maxBytes) { this.maxBytes = Math.max(0, maxBytes); }

    synchronized ObjectStore.StoredObject get(String key) { return files.get(key); }

    synchronized void keep(String key, ObjectStore.StoredObject file) {
        long size = file.bytes().length;
        if (size > MAX_ONE || size > maxBytes || key.startsWith(NEVER)) return;
        forget(key);
        files.put(key, file);
        bytes += size;
        var oldest = files.entrySet().iterator();
        while (bytes > maxBytes && oldest.hasNext()) {
            Map.Entry<String, ObjectStore.StoredObject> e = oldest.next();
            bytes -= e.getValue().bytes().length;
            oldest.remove();
        }
    }
    synchronized void forget(String key) {
        var old = files.remove(key);
        if (old != null) bytes -= old.bytes().length;
    }
    synchronized void clear() { files.clear(); bytes = 0; }
    synchronized long size() { return bytes; }
    synchronized int count() { return files.size(); }
}
