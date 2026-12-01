package dev.nortech.norpress.backups.domain;
import java.time.Instant;
import java.util.UUID;

/** One copy of the database: frequent or monthly, who started it, where it is stored and how it went. */
public record BackupRun(UUID id, Kind kind, Trigger trigger, Status status, String key, Long size, String error,
                        Instant startedAt, Instant finishedAt, Instant removedAt) {
    public enum Kind { RECENT, MONTHLY }
    public enum Trigger { SCHEDULE, MANUAL }
    public enum Status { RUNNING, OK, FAILED }
    public boolean ok() { return status == Status.OK; }
}
