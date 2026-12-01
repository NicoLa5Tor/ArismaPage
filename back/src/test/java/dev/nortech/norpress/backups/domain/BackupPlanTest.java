package dev.nortech.norpress.backups.domain;
import static org.junit.jupiter.api.Assertions.*;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import java.time.*;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** When a copy is due, how files are named and what the rotation removes (Bogotá is UTC-5). */
class BackupPlanTest {
    static final BackupPolicy DAILY_3AM = new BackupPolicy(true, BackupPolicy.Frequency.DAILY, DayOfWeek.SUNDAY, 3, 3, 3);
    static final BackupPolicy SUNDAY_10PM = new BackupPolicy(true, BackupPolicy.Frequency.WEEKLY, DayOfWeek.SUNDAY, 22, 4, 2);

    static BackupRun run(BackupRun.Status status, Instant at) { return new BackupRun(UUID.randomUUID(), BackupRun.Kind.RECENT, BackupRun.Trigger.SCHEDULE, status, null, null, null, at, null, null, null); }
    static Instant bogota(String local) { return LocalDateTime.parse(local).atZone(BackupPolicy.BOGOTA).toInstant(); }

    @Test void dailySlotsAreAtTheHourInBogota() {
        assertEquals(bogota("2026-12-01T03:00"), DAILY_3AM.lastSlot(bogota("2026-12-01T10:15")));
        assertEquals(bogota("2026-11-30T03:00"), DAILY_3AM.lastSlot(bogota("2026-12-01T02:59")), "before 3 a.m. the slot is yesterday's");
        assertEquals(bogota("2026-12-02T03:00"), DAILY_3AM.nextSlot(bogota("2026-12-01T10:15")));
    }
    @Test void weeklySlotsFallOnTheirDay() {
        // 2026-12-01 is a Tuesday: the latest Sunday 10 p.m. is 2026-11-29
        assertEquals(bogota("2026-11-29T22:00"), SUNDAY_10PM.lastSlot(bogota("2026-12-01T09:00")));
        assertEquals(bogota("2026-12-06T22:00"), SUNDAY_10PM.nextSlot(bogota("2026-12-01T09:00")));
        assertEquals(bogota("2026-11-29T22:00"), SUNDAY_10PM.lastSlot(bogota("2026-12-06T21:00")), "that Sunday before 10 p.m. is still last week's");
    }
    @Test void dueOnceASlotUntilACopyCoversIt() {
        var now = bogota("2026-12-01T03:10");
        assertTrue(BackupPlan.due(DAILY_3AM.lastSlot(now), now, List.of()));
        assertFalse(BackupPlan.due(DAILY_3AM.lastSlot(now), now, List.of(run(BackupRun.Status.OK, bogota("2026-12-01T03:01")))));
        assertTrue(BackupPlan.due(DAILY_3AM.lastSlot(now), now, List.of(run(BackupRun.Status.OK, bogota("2026-11-30T03:01")))), "yesterday's copy does not cover today");
    }
    @Test void aFailedSlotIsRetriedHourlyAtMostThreeTimes() {
        var first = run(BackupRun.Status.FAILED, bogota("2026-12-01T03:00"));
        assertFalse(BackupPlan.due(DAILY_3AM.lastSlot(bogota("2026-12-01T03:40")), bogota("2026-12-01T03:40"), List.of(first)), "waits an hour");
        assertTrue(BackupPlan.due(DAILY_3AM.lastSlot(bogota("2026-12-01T04:05")), bogota("2026-12-01T04:05"), List.of(first)));
        var second = run(BackupRun.Status.FAILED, bogota("2026-12-01T04:05"));
        var third = run(BackupRun.Status.FAILED, bogota("2026-12-01T05:10"));
        assertFalse(BackupPlan.due(DAILY_3AM.lastSlot(bogota("2026-12-01T09:00")), bogota("2026-12-01T09:00"), List.of(first, second, third)), "gives up after three");
    }
    @Test void aRunningCopyBlocksUntilItLooksDead() {
        var running = run(BackupRun.Status.RUNNING, bogota("2026-12-01T03:00"));
        assertFalse(BackupPlan.due(DAILY_3AM.lastSlot(bogota("2026-12-01T03:30")), bogota("2026-12-01T03:30"), List.of(running)));
        assertTrue(BackupPlan.due(DAILY_3AM.lastSlot(bogota("2026-12-01T05:30")), bogota("2026-12-01T05:30"), List.of(running)), "after two hours it died with its server");
    }
    @Test void namesCarryTheBogotaDateSoTheOldestComesFirst() {
        var at = Instant.parse("2026-12-01T08:05:00Z");
        assertEquals("respaldos/frecuentes/2026-12-01-030500.dump.enc", BackupPlan.recentKey(at));
        assertEquals("respaldos/mensuales/2026-12.dump.enc", BackupPlan.monthlyKey(at));
        assertEquals("respaldos/mensuales/2026-11.dump.enc", BackupPlan.monthlyKey(Instant.parse("2026-12-01T03:00:00Z")), "still November in Bogotá");
    }
    @Test void rotationLeavesTheNewest() {
        var keys = List.of("respaldos/frecuentes/2026-12-03-0300.dump.enc", "respaldos/frecuentes/2026-12-01-0300.dump.enc", "respaldos/frecuentes/2026-12-04-0300.dump.enc", "respaldos/frecuentes/2026-12-02-0300.dump.enc");
        assertEquals(List.of("respaldos/frecuentes/2026-12-01-0300.dump.enc"), BackupPlan.toRemove(keys, 3));
        assertEquals(List.of(), BackupPlan.toRemove(keys, 4));
        assertEquals(4, BackupPlan.toRemove(keys, 0).size(), "0 monthly copies: none stays");
    }
    @Test void thePolicyRefusesNonsense() {
        assertThrows(IllegalArgumentException.class, () -> new BackupPolicy(true, BackupPolicy.Frequency.DAILY, DayOfWeek.MONDAY, 24, 3, 3));
        assertThrows(IllegalArgumentException.class, () -> new BackupPolicy(true, BackupPolicy.Frequency.DAILY, DayOfWeek.MONDAY, 3, 0, 3));
        assertEquals(BackupPolicy.DEFAULT, BackupPolicy.fromMap(java.util.Map.of("hour", 99)), "a broken saved value falls back to the default");
    }
}
