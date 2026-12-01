package dev.nortech.norpress.backups.application;
import dev.nortech.norpress.backups.domain.BackupRun;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Ports of the backups. */
public final class BackupPorts {
    private BackupPorts() {}

    public interface BackupRuns {
        BackupRun start(BackupRun.Kind kind, BackupRun.Trigger trigger, UUID actor);
        void finish(UUID id, String key, long size);
        void fail(UUID id, String error);
        /** A copy of the files ended: what it did, and the bytes it copied. */
        void finishFiles(UUID id, String target, long bytes, String detail);
        /** A file the rotation deleted. */
        void removed(String key);
        /** Copies started at or after the instant. */
        List<BackupRun> since(Instant from);
        /** The newest copies, newest first. */
        List<BackupRun> latest(int limit);
        Optional<BackupRun> find(UUID id);
        /**
         * Runs the work only if no other server of the store is backing up right now (a lock held by the database);
         * false when another one has it.
         */
        boolean exclusively(Runnable work);
    }
    /** Files in the copy that are no longer in the cloud storage, and since when. */
    public interface MissingFiles {
        Map<String, Instant> all();
        void mark(Collection<String> keys, Instant since);
        void forget(Collection<String> keys);
    }
    /** Writes a full copy of the database to the file (pg_dump custom format, compressed). */
    public interface DatabaseDump { void dumpTo(Path file); }
    /** Encrypts a copy with the server's key before it leaves the server. */
    public interface BackupCipher { void encrypt(Path plain, Path sealed); }
}
