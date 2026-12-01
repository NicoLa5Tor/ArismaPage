package dev.nortech.norpress.backups.domain;
import java.time.Instant;
import java.util.UUID;

/**
 * One copy: of the database (frequent or monthly) or of the files (to the second storage), who started it, where it is
 * stored, how it went and, for the files, what it did.
 */
public record BackupRun(UUID id, Kind kind, Trigger trigger, Status status, String key, Long size, String error,
                        Instant startedAt, Instant finishedAt, Instant removedAt, String detail) {
    public enum Kind { RECENT, MONTHLY, FILES }
    public enum Trigger { SCHEDULE, MANUAL }
    public enum Status { RUNNING, OK, FAILED }
    public boolean ok() { return status == Status.OK; }
}
