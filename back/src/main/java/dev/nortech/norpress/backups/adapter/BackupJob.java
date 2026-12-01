package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupService;
import io.quarkus.scheduler.Scheduled;
import io.smallrye.common.annotation.RunOnVirtualThread;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Every ten minutes looks whether the backup the administrator set is due (most of the time it is not and returns at
 * once). It runs on a virtual thread: while pg_dump and the upload work, it holds none of the server's threads.
 */
@ApplicationScoped
public class BackupJob {
    @Inject BackupService backups;

    @Scheduled(every = "${norpress.backups.every:10m}", delayed = "3m", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    @RunOnVirtualThread
    void run() { backups.tick(); }
}
