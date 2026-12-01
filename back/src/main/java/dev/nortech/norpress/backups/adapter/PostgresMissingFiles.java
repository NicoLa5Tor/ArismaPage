package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupPorts.MissingFiles;
import dev.nortech.norpress.shared.adapter.Jdbc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import javax.sql.DataSource;
import java.time.Instant;
import java.util.*;

@ApplicationScoped
public class PostgresMissingFiles implements MissingFiles {
    @Inject DataSource db;

    public Map<String, Instant> all() {
        var out = new HashMap<String, Instant>();
        for (var r : Jdbc.with(db, c -> Jdbc.list(c, "SELECT object_key,missing_since FROM file_mirror_missing"))) out.put((String) r.get("objectKey"), (Instant) r.get("missingSince"));
        return out;
    }
    public void mark(Collection<String> keys, Instant since) {
        Jdbc.with(db, c -> { for (String k : keys) Jdbc.update(c, "INSERT INTO file_mirror_missing(object_key,missing_since) VALUES(?,?) ON CONFLICT DO NOTHING", k, since); return null; });
    }
    public void forget(Collection<String> keys) {
        Jdbc.with(db, c -> { for (String k : keys) Jdbc.update(c, "DELETE FROM file_mirror_missing WHERE object_key=?", k); return null; });
    }
}
