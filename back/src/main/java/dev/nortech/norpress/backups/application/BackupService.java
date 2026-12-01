package dev.nortech.norpress.backups.application;
import dev.nortech.norpress.backups.application.BackupPorts.*;
import dev.nortech.norpress.backups.domain.BackupPlan;
import dev.nortech.norpress.backups.domain.BackupRun;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import dev.nortech.norpress.notifications.application.NotificationService;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import dev.nortech.norpress.settings.domain.MirrorSettings;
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

    /** What the panel shows: the rules, whether copies can be made at all, the next one, the latest ones and the copy of the files. */
    public record Status(BackupPolicy policy, boolean ready, Instant next, List<BackupRun> runs, Mirror mirror) {}
    /** The copy of the files: where it goes, whether the other storage's secret is stored, whether the server has storage, the last one. */
    public record Mirror(MirrorSettings settings, boolean secretStored, boolean serverStorage, BackupRun last) {}

    @Inject BackupRuns runs;
    @Inject DatabaseDump dump;
    @Inject BackupCipher cipher;
    @Inject StorageBackends backends;
    @Inject StoreSettingsService settings;
    @Inject NotificationService notifications;
    @Inject MissingFiles missing;
    @Inject dev.nortech.norpress.media.application.StorageService storage;
    Clock clock = Clock.systemUTC();

    public Status status() {
        var policy = settings.backups();
        var copies = runs.latest(40);
        var last = copies.stream().filter(r -> r.kind() == BackupRun.Kind.FILES).findFirst().orElse(null);
        var mirror = new Mirror(settings.mirror(), settings.mirrorSecret() != null, backends.serverConfigured(), last);
        return new Status(policy, ready(), policy.enabled() && ready() ? policy.nextSlot(clock.instant()) : null,
            copies.stream().filter(r -> r.kind() != BackupRun.Kind.FILES).limit(20).toList(), mirror);
    }
    /** Copies go only to the store's own cloud storage, never to the server they are meant to protect. */
    boolean ready() { return backends.cloudActive(); }

    public Status save(BackupPolicy policy, UUID actor) {
        if (policy.enabled() && !ready()) throw new IllegalArgumentException("Primero pasa los archivos de la tienda a tu almacenamiento en la nube (arriba). Los respaldos se guardan allí");
        settings.save(policy, actor);
        return status();
    }

    /** The periodic job: makes the scheduled database copy when it is due, then the daily copy of the files. */
    public void tick() {
        if (!ready()) return;
        var policy = settings.backups();
        var now = clock.instant();
        if (policy.enabled() && due(policy, now)) runs.exclusively(() -> {
            // another server may have made it while this one waited for the lock
            if (due(policy, clock.instant())) make(policy, BackupRun.Trigger.SCHEDULE, null);
        });
        if (settings.mirror().enabled() && mirrorDue(policy, clock.instant())) runs.exclusively(() -> {
            if (mirrorDue(policy, clock.instant())) mirror(BackupRun.Trigger.SCHEDULE, null);
        });
    }
    /** The files are copied every day at the hour of the backups, whether those are daily or weekly. */
    private boolean mirrorDue(BackupPolicy policy, Instant now) {
        var slot = new BackupPolicy(true, BackupPolicy.Frequency.DAILY, policy.day(), policy.hour(), 1, 0).lastSlot(now);
        return BackupPlan.due(BackupRun.Kind.FILES, slot, now, runs.since(slot));
    }

    /**
     * Where the second copy of the files goes. "Otro almacenamiento" is saved only once a file could be written, read
     * and deleted there; a blank secret keeps the stored one.
     */
    public Status saveMirror(MirrorSettings value, String secret, UUID actor) {
        if (value.enabled() && !ready()) throw new IllegalArgumentException("Primero pasa los archivos de la tienda a tu almacenamiento en la nube (arriba)");
        String clean = secret == null || secret.isBlank() ? null : secret.trim();
        if (value.target() == MirrorSettings.Target.SERVER) {
            if (value.enabled() && !backends.serverConfigured()) throw new IllegalArgumentException("Este servidor no tiene almacenamiento propio: elige otro almacenamiento");
        } else {
            var cloud = settings.storage();
            if (value.endpoint().equals(cloud.endpoint()) && value.bucket().equals(cloud.bucket())) throw new IllegalArgumentException("La copia debe ir a otro bucket, no al mismo donde están los archivos");
            String used = clean != null ? clean : settings.mirrorSecret();
            if (used == null) throw new IllegalArgumentException("Pega el Secret Access Key del otro almacenamiento");
            storage.check(new StorageBackends.Cloud(value.endpoint(), value.bucket(), value.accessKeyId(), used));
        }
        settings.saveMirror(value, clean, actor);
        return status();
    }

    /** "Copiar ahora": the copy of the files in the background. */
    public Status startMirror(UUID actor) {
        if (!ready()) throw new IllegalArgumentException("Primero pasa los archivos de la tienda a tu almacenamiento en la nube");
        Thread.ofVirtual().name("copia-de-archivos").start(() -> {
            if (!runs.exclusively(() -> mirror(BackupRun.Trigger.MANUAL, actor))) LOG.info("Ya había una copia en curso");
        });
        return status();
    }

    void mirror(BackupRun.Trigger trigger, UUID actor) {
        var run = runs.start(BackupRun.Kind.FILES, trigger, actor);
        var target = settings.mirror();
        ObjectStore to = null;
        try {
            var from = backends.cloud().orElseThrow(() -> new IllegalStateException("El almacenamiento en la nube no está configurado"));
            String label;
            if (target.target() == MirrorSettings.Target.SERVER) { to = backends.server(); label = "Servidor de la tienda"; }
            else {
                String secret = settings.mirrorSecret();
                if (secret == null) throw new IllegalStateException("Falta el Secret Access Key del otro almacenamiento");
                to = backends.open(new StorageBackends.Cloud(target.endpoint(), target.bucket(), target.accessKeyId(), secret));
                label = target.bucket();
            }
            var result = FileMirror.run(from, to, missing, clock.instant());
            runs.finishFiles(run.id(), label, result.bytes(), result.detail());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "La copia de los archivos falló", e);
            String reason = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            runs.fail(run.id(), reason.length() > 500 ? reason.substring(0, 500) : reason);
            notifications.storeAlert("La copia de seguridad de los archivos falló", "No se pudo copiar los archivos de la tienda: " + reason
                + ". Revísalo en Ajustes → Archivos y respaldos; la tienda lo vuelve a intentar en una hora.", null);
        } finally {
            if (target.target() == MirrorSettings.Target.CUSTOM && to instanceof AutoCloseable c) try { c.close(); } catch (Exception ignored) { }
        }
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
        var run = runs.find(id).filter(r -> r.kind() != BackupRun.Kind.FILES && r.ok() && r.key() != null && r.removedAt() == null).orElseThrow(() -> new NotFound("Ese respaldo ya no está guardado"));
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
