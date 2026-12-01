package dev.nortech.norpress.backups.application;
import dev.nortech.norpress.backups.application.BackupPorts.MissingFiles;
import dev.nortech.norpress.backups.domain.BackupPlan;
import dev.nortech.norpress.media.application.ObjectStore;
import java.time.Instant;
import java.util.*;

/**
 * One copy of the store's files from its cloud storage to the second storage: one copy of each file (only the new or
 * changed ones travel), the latest database backup under one fixed name instead of the whole history, and a file that
 * disappeared from the cloud storage stays in the copy for 30 days before it is deleted there too.
 */
final class FileMirror {
    /** What one copy did. */
    record Result(int copied, long bytes, int deleted, int total) {
        String detail() { return copied + " copiados, " + deleted + " borrados, " + total + " en la copia"; }
    }

    private FileMirror() {}

    static Result run(ObjectStore from, ObjectStore to, MissingFiles missing, Instant now) {
        var source = new HashMap<String, Long>();
        for (var e : from.list("")) if (!e.key().startsWith(BackupPlan.BACKUPS)) source.put(e.key(), e.size());
        var copy = new HashMap<String, Long>();
        for (var e : to.list("")) copy.put(e.key(), e.size());

        int copied = 0; long bytes = 0;
        for (var e : new TreeMap<>(source).entrySet()) {
            if (Objects.equals(copy.get(e.getKey()), e.getValue())) continue;
            var file = from.get(e.getKey());
            to.put(e.getKey(), file.bytes(), file.contentType() == null ? "application/octet-stream" : file.contentType());
            copied++; bytes += file.bytes().length;
        }
        // the latest database backup only, always under the same name
        var latest = from.list(BackupPlan.RECENT).stream().map(ObjectStore.Entry::key).max(Comparator.naturalOrder());
        if (latest.isPresent()) {
            var file = from.get(latest.get());
            to.put(BackupPlan.LATEST, file.bytes(), "application/octet-stream");
            bytes += file.bytes().length;
        }

        // what is in the copy but no longer in the cloud: wait 30 days, then delete it there too
        var gone = new TreeSet<String>();
        for (String key : copy.keySet()) if (!key.startsWith(BackupPlan.BACKUPS) && !source.containsKey(key)) gone.add(key);
        var known = missing.all();
        var back = known.keySet().stream().filter(k -> !gone.contains(k)).toList();
        if (!back.isEmpty()) missing.forget(back);
        var fresh = gone.stream().filter(k -> !known.containsKey(k)).toList();
        if (!fresh.isEmpty()) missing.mark(fresh, now);
        var expired = gone.stream().filter(k -> known.containsKey(k) && !known.get(k).isAfter(now.minus(BackupPlan.KEEP_MISSING))).toList();
        for (String key : expired) to.delete(key);
        if (!expired.isEmpty()) missing.forget(expired);

        return new Result(copied, bytes, expired.size(), to.list("").size());
    }
}
