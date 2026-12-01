package dev.nortech.norpress.backups.application;
import dev.nortech.norpress.backups.application.BackupPorts.*;
import dev.nortech.norpress.backups.domain.BackupPlan;
import dev.nortech.norpress.backups.domain.BackupRun;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import dev.nortech.norpress.notifications.application.NotificationService;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import dev.nortech.norpress.shared.domain.NotFound;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Copies of the database in the store's cloud storage, as the administrator set them in the panel: frequent ones (daily
 * or weekly at an hour), the first of each month kept apart, and only the newest ones of each kind. Every copy is
 * encrypted with the server's key before it leaves the server. Restoring is done by hand (see README).
 */
@ApplicationScoped
public class BackupService {
    private static final Logger LOG = Logger.getLogger(BackupService.class.getName());
    static final String TYPE = "application/octet-stream";

    /** What the panel shows: the rules, whether copies can be made at all, the next one and the latest ones. */
    public record Status(BackupPolicy policy, boolean ready, Instant next, List<BackupRun> runs) {}

    @Inject BackupRuns runs;
    @Inject DatabaseDump dump;
    @Inject BackupCipher cipher;
    @Inject StorageBackends backends;
    @Inject StoreSettingsService settings;
    @Inject NotificationService notifications;
    Clock clock = Clock.systemUTC();

    public Status status() {
        var policy = settings.backups();
        return new Status(policy, ready(), policy.enabled() && ready() ? policy.nextSlot(clock.instant()) : null, runs.latest(20));
    }
    /** Copies go only to the store's own cloud storage, never to the server they are meant to protect. */
    boolean ready() { return backends.cloudActive(); }

    public Status save(BackupPolicy policy, UUID actor) {
        if (policy.enabled() && !ready()) throw new IllegalArgumentException("Primero pasa los archivos de la tienda a tu almacenamiento en la nube (arriba). Los respaldos se guardan allí");
        settings.save(policy, actor);
        return status();
    }

    /** The periodic job: makes the scheduled copy when it is due. */
    public void tick() {
        if (!ready()) return;
        var policy = settings.backups();
        var now = clock.instant();
        if (!policy.enabled() || !due(policy, now)) return;
        runs.exclusively(() -> {
            // another server may have made it while this one waited for the lock
            if (due(policy, clock.instant())) make(policy, BackupRun.Trigger.SCHEDULE, null);
        });
    }

    private boolean due(BackupPolicy policy, java.time.Instant now) { var slot = policy.lastSlot(now); return BackupPlan.due(slot, now, runs.since(slot)); }

    /** "Respaldar ahora": in the background; the panel asks for the list meanwhile. */
    public Status startNow(UUID actor) {
        if (!ready()) throw new IllegalArgumentException("Primero pasa los archivos de la tienda a tu almacenamiento en la nube");
        var policy = settings.backups();
        Thread.ofVirtual().name("respaldo-manual").start(() -> {
            if (!runs.exclusively(() -> make(policy, BackupRun.Trigger.MANUAL, actor))) LOG.info("Ya había un respaldo en curso");
        });
        return status();
    }

    /** The encrypted file of a copy, to download it. */
    public ObjectStore.StoredObject file(UUID id) {
        var run = runs.find(id).filter(r -> r.ok() && r.key() != null && r.removedAt() == null).orElseThrow(() -> new NotFound("Ese respaldo ya no está guardado"));
        return backends.cloud().orElseThrow(() -> new NotFound("El almacenamiento en la nube no está configurado")).get(run.key());
    }
    public String fileName(UUID id) { return runs.find(id).map(BackupRun::key).map(k -> k.substring(k.lastIndexOf('/') + 1)).orElse("respaldo.dump.enc"); }

    /** One copy: dump, encrypt, upload, the monthly one when the month has none yet, and the rotation. */
    void make(BackupPolicy policy, BackupRun.Trigger trigger, UUID actor) {
        var run = runs.start(BackupRun.Kind.RECENT, trigger, actor);
        Path plain = null, sealed = null;
        try {
            var store = backends.cloud().orElseThrow(() -> new IllegalStateException("El almacenamiento en la nube no está configurado"));
            plain = Files.createTempFile("respaldo-", ".dump");
            sealed = Files.createTempFile("respaldo-", ".dump.enc");
            dump.dumpTo(plain);
            cipher.encrypt(plain, sealed);
            var at = clock.instant();
            String key = BackupPlan.recentKey(at);
            store.putFile(key, sealed, TYPE);
            runs.finish(run.id(), key, Files.size(sealed));
            if (policy.keepMonthly() > 0 && store.list(BackupPlan.monthlyKey(at)).isEmpty()) {
                var monthly = runs.start(BackupRun.Kind.MONTHLY, trigger, actor);
                String monthlyKey = BackupPlan.monthlyKey(at);
                store.putFile(monthlyKey, sealed, TYPE);
                runs.finish(monthly.id(), monthlyKey, Files.size(sealed));
            }
            rotate(store, BackupPlan.RECENT, policy.keepRecent());
            rotate(store, BackupPlan.MONTHLY, Math.max(policy.keepMonthly(), 0));
        } catch (RuntimeException | IOException e) {
            LOG.log(Level.WARNING, "El respaldo de la base falló", e);
            String reason = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            runs.fail(run.id(), reason.length() > 500 ? reason.substring(0, 500) : reason);
            notifications.storeAlert("El respaldo de la base de datos falló", "No se pudo hacer el respaldo de la base de datos: " + reason
                + ". Revísalo en Ajustes → Archivos y respaldos; la tienda lo vuelve a intentar en una hora.", null);
        } finally {
            delete(plain); delete(sealed);
        }
    }

    /** Leaves the newest `keep`; a file the storage refuses to delete (protected for some days) waits for the next time. */
    void rotate(ObjectStore store, String prefix, int keep) {
        var keys = store.list(prefix).stream().map(ObjectStore.Entry::key).toList();
        for (String key : BackupPlan.toRemove(keys, keep)) {
            try { store.delete(key); runs.removed(key); }
            catch (RuntimeException e) { LOG.info("El respaldo " + key + " aún no se puede borrar: " + e.getMessage()); }
        }
    }
    private static void delete(Path file) { if (file != null) try { Files.deleteIfExists(file); } catch (IOException ignored) { } }
}
