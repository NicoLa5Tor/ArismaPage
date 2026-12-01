package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.shared.domain.NotFound;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Object;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** One bucket of an S3 compatible storage, with its client (kept open: the client is thread safe and reused). */
final class S3Bucket implements ObjectStore, AutoCloseable {
    private final S3Client client;
    private final String bucket;

    S3Bucket(S3Client client, String bucket) { this.client = client; this.bucket = bucket; }

    public void put(String key, byte[] bytes, String contentType) {
        client.putObject(b -> b.bucket(bucket).key(key).contentType(contentType), RequestBody.fromBytes(bytes));
    }
    public void putFile(String key, Path file, String contentType) {
        client.putObject(b -> b.bucket(bucket).key(key).contentType(contentType), RequestBody.fromFile(file));
    }
    public StoredObject get(String key) {
        try { var r = client.getObjectAsBytes(b -> b.bucket(bucket).key(key)); return new StoredObject(r.asByteArray(), r.response().contentType()); }
        catch (NoSuchKeyException e) { throw new NotFound("El archivo no existe en el almacenamiento"); }
    }
    public void delete(String key) { client.deleteObject(b -> b.bucket(bucket).key(key)); }
    public List<Entry> list(String prefix) {
        var out = new ArrayList<Entry>();
        for (S3Object o : client.listObjectsV2Paginator(b -> b.bucket(bucket).prefix(prefix == null ? "" : prefix)).contents()) out.add(new Entry(o.key(), o.size()));
        return out;
    }
    public void close() { client.close(); }
}
