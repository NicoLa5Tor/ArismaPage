package dev.nortech.norpress.media.application;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Private object storage for the store's files: images, catalogs, invoices, legal documents and database backups
 * (S3 compatible: the server's own storage or the store's Cloudflare R2).
 */
public interface ObjectStore {
    record StoredObject(byte[] bytes, String contentType) {}
    /** One stored file: its key and size in bytes. */
    record Entry(String key, long size) {}
    void put(String key, byte[] bytes, String contentType);
    StoredObject get(String key);
    void delete(String key);
    /** Every file whose key starts with the prefix ("" for all), in key order. */
    default List<Entry> list(String prefix) { throw new UnsupportedOperationException("Este almacenamiento no lista archivos"); }
    /** Uploads a file from disk, for large ones (backups) that should not sit whole in memory. */
    default void putFile(String key, Path file, String contentType) {
        try { put(key, Files.readAllBytes(file), contentType); } catch (IOException e) { throw new UncheckedIOException(e); }
    }
}
