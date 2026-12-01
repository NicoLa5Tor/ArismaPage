package dev.nortech.norpress.settings.domain;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * When the store backs up its database and how many copies it keeps (Bogotá time). The frequent copy runs every day or
 * once a week at `hour`; the newest `keepRecent` stay and the oldest goes when a new one arrives. The first copy of each
 * month is also kept apart as the monthly one, the newest `keepMonthly` of them (0: no monthly copies).
 */
public record BackupPolicy(boolean enabled, Frequency frequency, DayOfWeek day, int hour, int keepRecent, int keepMonthly) {
    public static final String KEY = "backups";
    public static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    public enum Frequency { DAILY, WEEKLY }
    public static final BackupPolicy DEFAULT = new BackupPolicy(false, Frequency.DAILY, DayOfWeek.SUNDAY, 3, 7, 3);

    public BackupPolicy {
        if (frequency == null) frequency = Frequency.DAILY;
        if (day == null) day = DayOfWeek.SUNDAY;
        if (hour < 0 || hour > 23) throw new IllegalArgumentException("La hora va de 0 a 23");
        if (keepRecent < 1 || keepRecent > 60) throw new IllegalArgumentException("Guarda entre 1 y 60 respaldos");
        if (keepMonthly < 0 || keepMonthly > 36) throw new IllegalArgumentException("Guarda entre 0 y 36 respaldos mensuales");
    }

    public BackupPolicy withEnabled(boolean on) { return new BackupPolicy(on, frequency, day, hour, keepRecent, keepMonthly); }

    /** The latest moment a copy was due at or before `now` (the slot a copy made after it covers). */
    public Instant lastSlot(Instant now) {
        var local = now.atZone(BOGOTA);
        var slot = local.withHour(hour).withMinute(0).withSecond(0).withNano(0);
        if (frequency == Frequency.WEEKLY) slot = slot.with(TemporalAdjusters.previousOrSame(day));
        if (slot.isAfter(local)) slot = frequency == Frequency.WEEKLY ? slot.minusWeeks(1) : slot.minusDays(1);
        return slot.toInstant();
    }
    /** The next moment a copy is due after `now`. */
    public Instant nextSlot(Instant now) {
        var last = lastSlot(now).atZone(BOGOTA);
        return (frequency == Frequency.WEEKLY ? last.plusWeeks(1) : last.plusDays(1)).toInstant();
    }
    /** The month a copy made at `at` belongs to, as its monthly copy is named (2026-12). */
    public static String month(Instant at) { return YearMonth.from(at.atZone(BOGOTA)).toString(); }

    public static BackupPolicy fromMap(Map<String, Object> m) {
        if (m == null || m.isEmpty()) return DEFAULT;
        try {
            return new BackupPolicy(Boolean.TRUE.equals(m.get("enabled")),
                Frequency.valueOf(String.valueOf(m.getOrDefault("frequency", "DAILY")).toUpperCase(Locale.ROOT)),
                DayOfWeek.valueOf(String.valueOf(m.getOrDefault("day", "SUNDAY")).toUpperCase(Locale.ROOT)),
                number(m, "hour", DEFAULT.hour), number(m, "keepRecent", DEFAULT.keepRecent), number(m, "keepMonthly", DEFAULT.keepMonthly));
        } catch (IllegalArgumentException e) { return DEFAULT; }
    }
    public Map<String, Object> toMap() {
        var out = new LinkedHashMap<String, Object>();
        out.put("enabled", enabled); out.put("frequency", frequency.name()); out.put("day", day.name()); out.put("hour", hour);
        out.put("keepRecent", keepRecent); out.put("keepMonthly", keepMonthly);
        return out;
    }
    private static int number(Map<String, Object> m, String key, int fallback) { return m.get(key) instanceof Number n ? n.intValue() : fallback; }
}
