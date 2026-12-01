package dev.nortech.norpress.backups.application;
import static org.junit.jupiter.api.Assertions.*;
import dev.nortech.norpress.backups.adapter.AesBackupCipherAccess;
import dev.nortech.norpress.backups.application.BackupPorts.*;
import dev.nortech.norpress.backups.domain.BackupRun;
import dev.nortech.norpress.media.application.MemoryStore;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import dev.nortech.norpress.notifications.application.NotificationService;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.*;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A copy end to end with the storage, the database and the clock in memory; the encryption is the real one. */
class BackupServiceTest {
    static final byte[] KEY = new byte[32];
    static final byte[] DUMP = "PGDMP contenido de la base".getBytes(StandardCharsets.UTF_8);

    static class Runs implements BackupRuns {
        final Map<UUID, BackupRun> all = new LinkedHashMap<>(); Clock clock;
        public BackupRun start(BackupRun.Kind kind, BackupRun.Trigger trigger, UUID actor) { var r = new BackupRun(UUID.randomUUID(), kind, trigger, BackupRun.Status.RUNNING, null, null, null, clock.instant(), null, null); all.put(r.id(), r); return r; }
        public void finish(UUID id, String key, long size) { var r = all.get(id); all.put(id, new BackupRun(id, r.kind(), r.trigger(), BackupRun.Status.OK, key, size, null, r.startedAt(), clock.instant(), null)); }
        public void fail(UUID id, String error) { var r = all.get(id); all.put(id, new BackupRun(id, r.kind(), r.trigger(), BackupRun.Status.FAILED, null, null, error, r.startedAt(), clock.instant(), null)); }
        public void removed(String key) { all.replaceAll((id, r) -> key.equals(r.key()) ? new BackupRun(id, r.kind(), r.trigger(), r.status(), r.key(), r.size(), r.error(), r.startedAt(), r.finishedAt(), clock.instant()) : r); }
        public List<BackupRun> since(Instant from) { return all.values().stream().filter(r -> !r.startedAt().isBefore(from)).toList(); }
        public List<BackupRun> latest(int limit) { return all.values().stream().sorted(Comparator.comparing(BackupRun::startedAt).reversed()).limit(limit).toList(); }
        public Optional<BackupRun> find(UUID id) { return Optional.ofNullable(all.get(id)); }
        public boolean exclusively(Runnable work) { work.run(); return true; }
    }
    static class Settings extends StoreSettingsService {
        BackupPolicy policy = new BackupPolicy(true, BackupPolicy.Frequency.DAILY, DayOfWeek.SUNDAY, 3, 2, 1);
        @Override public BackupPolicy backups() { return policy; }
        @Override public BackupPolicy save(BackupPolicy value, UUID actor) { policy = value; return value; }
    }
    static class Cloud implements StorageBackends {
        final MemoryStore store = new MemoryStore(); boolean active = true;
        public ObjectStore server() { throw new UnsupportedOperationException(); }
        public boolean serverConfigured() { return false; }
        public Optional<ObjectStore> cloud() { return Optional.of(store); }
        public ObjectStore open(StorageBackends.Cloud c) { return store; }
        public boolean cloudActive() { return active; }
        public void refresh() { }
    }
    static class Alerts extends NotificationService { final List<String> sent = new ArrayList<>(); @Override public void storeAlert(String subject, String text, UUID orderId) { sent.add(subject + " | " + text); } }

    Runs runs; Settings settings; Cloud cloud; Alerts alerts; BackupService service; Instant now; boolean dumpFails;
    @BeforeEach void setUp() {
        runs = new Runs(); settings = new Settings(); cloud = new Cloud(); alerts = new Alerts();
        service = new BackupService(); service.runs = runs; service.settings = settings; service.backends = cloud; service.notifications = alerts;
        service.dump = file -> { if (dumpFails) throw new IllegalStateException("pg_dump terminó con error: conexión rechazada"); try { Files.write(file, DUMP); } catch (Exception e) { throw new RuntimeException(e); } };
        service.cipher = AesBackupCipherAccess.with(KEY);
        at("2026-12-01T03:05");
    }
    void at(String bogota) { now = LocalDateTime.parse(bogota).atZone(BackupPolicy.BOGOTA).toInstant(); service.clock = Clock.fixed(now, ZoneOffset.UTC); runs.clock = service.clock; }

    @Test void aDueCopyIsEncryptedUploadedAndKeptAsTheMonthOnes() throws Exception {
        service.tick();
        assertEquals(Set.of("respaldos/frecuentes/2026-12-01-030500.dump.enc", "respaldos/mensuales/2026-12.dump.enc"), cloud.store.files.keySet());
        byte[] sealed = cloud.store.get("respaldos/frecuentes/2026-12-01-030500.dump.enc").bytes();
        assertEquals("NPB1", new String(sealed, 0, 4, StandardCharsets.US_ASCII));
        assertFalse(new String(sealed, StandardCharsets.ISO_8859_1).contains("PGDMP"), "the dump never leaves in clear");
        assertArrayEquals(DUMP, open(sealed), "and opens back with the server's key");
        assertEquals(2, runs.all.values().stream().filter(BackupRun::ok).count());
        service.tick();
        assertEquals(2, runs.all.size(), "the slot is covered: nothing more until tomorrow");
    }
    @Test void onlyTheNewestStayAndOneMonthlyPerMonth() {
        for (String day : List.of("2026-12-01", "2026-12-02", "2026-12-03")) { at(day + "T03:05"); service.tick(); }
        assertEquals(List.of("respaldos/frecuentes/2026-12-02-030500.dump.enc", "respaldos/frecuentes/2026-12-03-030500.dump.enc"), keys("respaldos/frecuentes/"));
        assertEquals(List.of("respaldos/mensuales/2026-12.dump.enc"), keys("respaldos/mensuales/"));
        assertNotNull(runs.all.values().stream().filter(r -> "respaldos/frecuentes/2026-12-01-030500.dump.enc".equals(r.key())).findFirst().orElseThrow().removedAt(), "the panel knows it was removed");
        at("2027-01-01T03:05"); service.tick();
        assertEquals(List.of("respaldos/mensuales/2027-01.dump.enc"), keys("respaldos/mensuales/"), "keep 1 monthly: December goes");
    }
    @Test void aProtectedMonthlyWaitsForTheNextRotation() {
        service.tick();
        cloud.store.refuseDelete.add("respaldos/mensuales/2026-12.dump.enc");
        at("2027-01-01T03:05"); service.tick();
        assertEquals(2, keys("respaldos/mensuales/").size(), "the lock keeps it, nothing breaks");
        cloud.store.refuseDelete.clear();
        at("2027-01-02T03:05"); service.tick();
        assertEquals(List.of("respaldos/mensuales/2027-01.dump.enc"), keys("respaldos/mensuales/"));
    }
    @Test void aFailureIsRecordedAndTheStoreIsTold() {
        dumpFails = true;
        service.tick();
        var run = runs.all.values().iterator().next();
        assertEquals(BackupRun.Status.FAILED, run.status());
        assertTrue(run.error().contains("conexión rechazada"));
        assertEquals(1, alerts.sent.size());
        assertTrue(cloud.store.files.isEmpty());
        service.tick();
        assertEquals(1, runs.all.size(), "the retry waits an hour");
    }
    @Test void nothingUntilTheStoreUsesItsCloudStorage() {
        cloud.active = false;
        service.tick();
        assertTrue(runs.all.isEmpty());
        assertThrows(IllegalArgumentException.class, () -> service.save(settings.policy, null));
        assertThrows(IllegalArgumentException.class, () -> service.startNow(null));
    }

    List<String> keys(String prefix) { return cloud.store.list(prefix).stream().map(ObjectStore.Entry::key).toList(); }
    static byte[] open(byte[] sealed) throws Exception {
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(KEY, "AES"), new GCMParameterSpec(128, Arrays.copyOfRange(sealed, 4, 16)));
        return cipher.doFinal(sealed, 16, sealed.length - 16);
    }
}
