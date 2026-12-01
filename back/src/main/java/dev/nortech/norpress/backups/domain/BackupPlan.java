package dev.nortech.norpress.backups.domain;
import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;

/**
 * The rules of the backups, apart from where they run: when one is due, how the files are named and which ones the
 * rotation removes. Names carry the date (Bogotá time), so the oldest is the first in name order.
 */
public final class BackupPlan {
    private BackupPlan() {}
    public static final String RECENT = "respaldos/frecuentes/", MONTHLY = "respaldos/mensuales/";
    /** Everything under it is the database backups; the copy of the files keeps only the latest one, under LATEST. */
    public static final String BACKUPS = "respaldos/", LATEST = "respaldos/ultimo.dump.enc";
    /** A file missing from the cloud storage is deleted from the copy after this long. */
    public static final java.time.Duration KEEP_MISSING = java.time.Duration.ofDays(30);
    /** A slot that failed is tried again after an hour, at most three times. */
    public static final Duration RETRY_AFTER = Duration.ofHours(1);
    public static final int ATTEMPTS = 3;
    /** A copy still "running" after this long died with its server: it no longer blocks the next one. */
    public static final Duration STUCK = Duration.ofHours(2);
    public static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private static final DateTimeFormatter NAME = DateTimeFormatter.ofPattern("yyyy-MM-dd-HHmmss");

    /**
     * Whether a scheduled copy is due now: no copy covers the latest slot (the moment the last copy was due), nothing is
     * running, and a failed slot waits an hour between tries and gives up after three. `since` holds the copies started
     * at or after that slot, any order.
     */
    public static boolean due(Instant slot, Instant now, List<BackupRun> since) { return due(BackupRun.Kind.RECENT, slot, now, since); }
    /** The same rule for one kind of copy (the files have their own daily slot). */
    public static boolean due(BackupRun.Kind kind, Instant slot, Instant now, List<BackupRun> since) {
        var recent = since.stream().filter(r -> r.kind() == kind && !r.startedAt().isBefore(slot)).toList();
        if (recent.stream().anyMatch(BackupRun::ok)) return false;
        if (recent.stream().anyMatch(r -> r.status() == BackupRun.Status.RUNNING && r.startedAt().isAfter(now.minus(STUCK)))) return false;
        var failed = recent.stream().filter(r -> r.status() == BackupRun.Status.FAILED).toList();
        if (failed.size() >= ATTEMPTS) return false;
        return failed.stream().map(BackupRun::startedAt).max(Comparator.naturalOrder()).map(last -> !last.isAfter(now.minus(RETRY_AFTER))).orElse(true);
    }

    public static String recentKey(Instant at) { return RECENT + NAME.format(at.atZone(BOGOTA)) + ".dump.enc"; }
    public static String monthlyKey(Instant at) { return MONTHLY + YearMonth.from(at.atZone(BOGOTA)) + ".dump.enc"; }

    /** The keys the rotation removes so that only the newest `keep` stay. */
    public static List<String> toRemove(List<String> keys, int keep) {
        var sorted = keys.stream().sorted().toList();
        return sorted.size() <= keep ? List.of() : sorted.subList(0, sorted.size() - keep);
    }
}
