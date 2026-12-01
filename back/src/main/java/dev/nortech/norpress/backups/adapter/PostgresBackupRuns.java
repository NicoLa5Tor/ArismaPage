package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupPorts.BackupRuns;
import dev.nortech.norpress.backups.domain.BackupRun;
import dev.nortech.norpress.shared.adapter.Jdbc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import javax.sql.DataSource;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;

@ApplicationScoped
public class PostgresBackupRuns implements BackupRuns {
    /** The number every server of the store takes before backing up (pg advisory lock). */
    static final long LOCK = 0x4E50_4241_4B55_5031L;
    private static final String COLUMNS = "id,kind,trigger,status,object_key,size_bytes,error,started_at,finished_at,removed_at,detail";
    @Inject DataSource db;

    public BackupRun start(BackupRun.Kind kind, BackupRun.Trigger trigger, UUID actor) {
        var id = UUID.randomUUID();
        Jdbc.with(db, c -> Jdbc.update(c, "INSERT INTO backup_run(id,kind,trigger,status,started_by) VALUES(?,?,?,'running',?)", id, db(kind), db(trigger), actor));
        return find(id).orElseThrow();
    }
    public void finish(UUID id, String key, long size) {
        Jdbc.with(db, c -> Jdbc.update(c, "UPDATE backup_run SET status='ok',object_key=?,size_bytes=?,finished_at=now() WHERE id=?", key, size, id));
    }
    public void fail(UUID id, String error) {
        Jdbc.with(db, c -> Jdbc.update(c, "UPDATE backup_run SET status='failed',error=?,finished_at=now() WHERE id=?", error, id));
    }
    public void finishFiles(UUID id, String target, long bytes, String detail) {
        Jdbc.with(db, c -> Jdbc.update(c, "UPDATE backup_run SET status='ok',object_key=?,size_bytes=?,detail=?,finished_at=now() WHERE id=?", target, bytes, detail, id));
    }
    public void removed(String key) {
        Jdbc.with(db, c -> Jdbc.update(c, "UPDATE backup_run SET removed_at=now() WHERE object_key=? AND kind<>'files' AND removed_at IS NULL", key));
    }
    public List<BackupRun> since(Instant from) {
        return Jdbc.with(db, c -> Jdbc.list(c, "SELECT " + COLUMNS + " FROM backup_run WHERE started_at>=? ORDER BY started_at", from)).stream().map(PostgresBackupRuns::run).toList();
    }
    public List<BackupRun> latest(int limit) {
        return Jdbc.with(db, c -> Jdbc.list(c, "SELECT " + COLUMNS + " FROM backup_run ORDER BY started_at DESC LIMIT ?", limit)).stream().map(PostgresBackupRuns::run).toList();
    }
    public Optional<BackupRun> find(UUID id) {
        return Jdbc.with(db, c -> Jdbc.one(c, "SELECT " + COLUMNS + " FROM backup_run WHERE id=?", id)).map(PostgresBackupRuns::run);
    }

    /** The lock lives as long as its connection: held on one connection for the whole copy, released at the end. */
    public boolean exclusively(Runnable work) {
        try (var c = db.getConnection()) {
            boolean got;
            try (var s = c.prepareStatement("SELECT pg_try_advisory_lock(?)")) { s.setLong(1, LOCK); try (var r = s.executeQuery()) { r.next(); got = r.getBoolean(1); } }
            if (!got) return false;
            try { work.run(); }
            finally { try (var s = c.prepareStatement("SELECT pg_advisory_unlock(?)")) { s.setLong(1, LOCK); s.execute(); } }
            return true;
        } catch (SQLException e) { throw new IllegalStateException("No se pudo tomar el turno del respaldo", e); }
    }

    private static BackupRun run(Map<String, Object> r) {
        return new BackupRun((UUID) r.get("id"), BackupRun.Kind.valueOf(((String) r.get("kind")).toUpperCase(Locale.ROOT)),
            BackupRun.Trigger.valueOf(((String) r.get("trigger")).toUpperCase(Locale.ROOT)), BackupRun.Status.valueOf(((String) r.get("status")).toUpperCase(Locale.ROOT)),
            (String) r.get("objectKey"), r.get("sizeBytes") == null ? null : ((Number) r.get("sizeBytes")).longValue(), (String) r.get("error"),
            (Instant) r.get("startedAt"), (Instant) r.get("finishedAt"), (Instant) r.get("removedAt"), (String) r.get("detail"));
    }
    private static String db(Enum<?> e) { return e.name().toLowerCase(Locale.ROOT); }
}
