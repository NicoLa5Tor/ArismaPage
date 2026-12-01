package dev.nortech.norpress.media.application;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.StorageSettings;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * The store's cloud storage (Cloudflare R2) from the panel: its details are saved only once a file could be written,
 * read and deleted with them; then the store's files are copied there and, once every one is there, the store switches
 * to it. The server's storage is left as it was, as a copy, until whoever runs the server turns it off.
 */
@ApplicationScoped
public class StorageService {
    private static final Logger LOG = Logger.getLogger(StorageService.class.getName());
    static final String PROBE = "norpress-prueba-de-conexion.txt";

    /** How the copy goes: total files, copied so far, done (switched), or why it stopped. */
    public record Copy(boolean running, int total, int copied, boolean done, String error, Instant startedAt, Instant finishedAt) {
        static final Copy NONE = new Copy(false, 0, 0, false, null, null, null);
    }
    /** What the panel shows. The secret never goes back: only whether one is stored. */
    public record Status(StorageSettings settings, boolean secretStored, boolean serverStorage, Copy copy) {}

    @Inject StorageBackends backends;
    @Inject StoreSettingsService settings;
    Clock clock = Clock.systemUTC();
    private volatile Copy copy = Copy.NONE;

    public Status status() {
        var storage = settings.storage();
        return new Status(storage, settings.storageSecret() != null, backends.serverConfigured(), copy);
    }

    /**
     * Checks the details against the storage (write, read back, delete a small file) and saves them. A blank secret
     * keeps the stored one. Once the store uses its cloud storage, its bucket cannot change from here.
     */
    public Status save(String endpoint, String bucket, String accessKeyId, String secret, UUID actor) {
        var current = settings.storage();
        var next = new StorageSettings(endpoint, bucket, accessKeyId, current.active());
        if (!next.complete()) throw new IllegalArgumentException("Escribe la cuenta, el bucket y el Access Key ID");
        if (current.active() && (!next.endpoint().equals(current.endpoint()) || !next.bucket().equals(current.bucket())))
            throw new IllegalArgumentException("La tienda ya guarda sus archivos en este bucket. Para cambiarlo hay que mover los archivos a mano; escríbenos");
        String clean = secret == null || secret.isBlank() ? null : secret.trim();
        String used = clean != null ? clean : settings.storageSecret();
        if (used == null) throw new IllegalArgumentException("Pega el Secret Access Key");
        check(new StorageBackends.Cloud(next.endpoint(), next.bucket(), next.accessKeyId(), used));
        settings.saveStorage(next, clean, actor);
        backends.refresh();
        return status();
    }

    /** Writes, reads back and deletes a small file with these details; IllegalArgumentException saying why when it cannot. */
    public void check(StorageBackends.Cloud cloud) {
        var store = backends.open(cloud);
        try {
            byte[] probe = ("Prueba de NorPress " + clock.instant()).getBytes(java.nio.charset.StandardCharsets.UTF_8);
            store.put(PROBE, probe, "text/plain");
            if (!Arrays.equals(store.get(PROBE).bytes(), probe)) throw new IllegalArgumentException("El bucket respondió, pero no devolvió lo que se escribió");
            store.delete(PROBE);
        } catch (IllegalArgumentException e) { throw e; }
        catch (RuntimeException e) {
            LOG.log(Level.INFO, "La prueba del almacenamiento falló", e);
            throw new IllegalArgumentException("No se pudo escribir en el bucket con esos datos: " + reason(e));
        } finally { if (store instanceof AutoCloseable c) try { c.close(); } catch (Exception ignored) { } }
    }
    private static String reason(RuntimeException e) {
        String m = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
        if (m.contains("403") || m.contains("Access Denied") || m.contains("SignatureDoesNotMatch") || m.contains("InvalidAccessKeyId")) return "las llaves no tienen permiso sobre ese bucket.";
        if (m.contains("NoSuchBucket") || m.contains("404")) return "el bucket no existe en esa cuenta.";
        if (m.contains("UnknownHost") || m.contains("Unable to execute HTTP request")) return "no se pudo llegar a la dirección de la cuenta.";
        return m.length() > 200 ? m.substring(0, 200) : m;
    }

    /** Starts copying the store's files to its cloud storage in the background; the panel asks for the status meanwhile. */
    public synchronized Status startCopy() {
        if (copy.running()) return status();
        var storage = settings.storage();
        if (storage.active()) throw new IllegalArgumentException("La tienda ya guarda sus archivos en la nube");
        var cloud = backends.cloud().orElseThrow(() -> new IllegalArgumentException("Guarda primero los datos del almacenamiento"));
        if (!backends.serverConfigured()) throw new IllegalArgumentException("El servidor no tiene archivos que copiar");
        copy = new Copy(true, 0, 0, false, null, clock.instant(), null);
        Thread.ofVirtual().name("copia-a-la-nube").start(() -> run(backends.server(), cloud));
        return status();
    }

    /**
     * Copies what is missing (or of another size), checks that every file is there, switches the store to the cloud and
     * sweeps once more for anything written to the server just before the switch.
     */
    void run(ObjectStore from, ObjectStore to) {
        var started = copy.startedAt();
        try {
            var source = from.list("");
            copy = new Copy(true, source.size(), 0, false, null, started, null);
            var there = sizes(to);
            int copied = 0;
            for (var e : source) {
                if (!Objects.equals(there.get(e.key()), e.size())) copyOne(from, to, e.key());
                copy = new Copy(true, source.size(), ++copied, false, null, started, null);
            }
            // anything uploaded while copying, then the check: every file of the server is in the cloud with its size
            there = sizes(to);
            for (var e : from.list("")) if (!Objects.equals(there.get(e.key()), e.size())) copyOne(from, to, e.key());
            var checked = sizes(to);
            var missing = from.list("").stream().filter(e -> !Objects.equals(checked.get(e.key()), e.size())).count();
            if (missing > 0) throw new IllegalStateException(missing + " archivos no quedaron iguales en la nube");
            settings.saveStorage(settings.storage().activated(true), null, null);
            backends.refresh();
            // what reached the server between the check and the switch
            var after = sizes(to);
            for (var e : from.list("")) if (!after.containsKey(e.key())) copyOne(from, to, e.key());
            copy = new Copy(false, source.size(), source.size(), true, null, started, clock.instant());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "La copia de archivos a la nube se detuvo", e);
            var c = copy;
            copy = new Copy(false, c.total(), c.copied(), false, e.getMessage() == null ? "La copia se detuvo" : e.getMessage(), started, clock.instant());
        }
    }
    private static void copyOne(ObjectStore from, ObjectStore to, String key) {
        var object = from.get(key);
        to.put(key, object.bytes(), object.contentType() == null ? "application/octet-stream" : object.contentType());
    }
    private static Map<String, Long> sizes(ObjectStore store) {
        var out = new HashMap<String, Long>();
        for (var e : store.list("")) out.put(e.key(), e.size());
        return out;
    }
}
