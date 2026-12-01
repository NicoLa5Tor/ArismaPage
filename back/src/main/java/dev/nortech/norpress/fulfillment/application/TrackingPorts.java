package dev.nortech.norpress.fulfillment.application;
import dev.nortech.norpress.fulfillment.domain.TrackingEvent;
import dev.nortech.norpress.fulfillment.domain.TrackingPlan;
import dev.nortech.norpress.fulfillment.domain.TrackingStage;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/** Ports of automatic carrier tracking. */
public final class TrackingPorts {
    private TrackingPorts() {}

    /** A tracking number as the provider wants it, with the carrier's code in the provider. */
    public record Parcel(String number, Integer carrierKey) {}
    /** Outcome of starting to follow one number. quotaExhausted: the provider's own account ran out. */
    public record Registration(String number, boolean accepted, String error, boolean quotaExhausted) {}
    /** What the carrier says today about one number. */
    public record Report(String number, TrackingStage stage, List<TrackingEvent> events) {}

    /** The provider's own account, as its API reports it: numbers it can still register (total, used, left). */
    public record ProviderAccount(int total, int used, int remaining, int usedToday, int dailyLimit) {}

    /** The tracking service (17TRACK). Calls go over the network: never inside a database transaction. */
    public interface TrackingProvider {
        /** False while the server has no key for the provider. */
        boolean configured();
        /** At most 40 numbers per call. */
        List<Registration> register(List<Parcel> parcels);
        /** At most 40 numbers per call; numbers the provider has nothing about yet are left out. */
        List<Report> fetch(List<Parcel> parcels);
        /** The account's quota right now, asked to the provider. */
        ProviderAccount account();
        /** Checks a key before it is saved: the account it opens, or IllegalArgumentException when the provider refuses it. */
        ProviderAccount check(String key);
        /** Where the key in use comes from: "panel" (saved by the store), "servidor" (environment) or null (none). */
        String keySource();
    }
    /** The plan this store paid for; set on the server, not from the panel. */
    public interface TrackingAccount { TrackingPlan plan(); }

    /** A shipment on its way whose number is not followed yet (or whose number was corrected). */
    public record Pending(UUID shipmentId, UUID orderId, String carrier, String number) {}
    /** A followed shipment due for a new look. */
    public record Followed(UUID shipmentId, UUID orderId, String carrier, String number, Integer carrierKey) {}

    public interface TrackingRepository {
        List<Pending> pending(int limit);
        Optional<Pending> pendingFor(UUID orderId);
        /** Numbers started from the given instant on (the start of the month). */
        int registeredSince(Instant from);
        /** Records the number as followed and counts it against the month; drops movements of a previous number. */
        void registered(UUID shipmentId, String number, Integer carrierKey);
        /** The provider refused this number (bad format…): not retried until the team corrects it. */
        void rejected(UUID shipmentId, String number, String error);
        /** Followed shipments still on their way, not looked at for the given time. */
        List<Followed> due(Duration every, int limit);
        Optional<Followed> followed(UUID orderId);
        /** The followed shipment with that number, for a push from the provider. */
        Optional<Followed> followedByNumber(String number);
        /**
         * Stores the stage (null keeps the current one) and the movements not seen before; marks it as looked at.
         * Returns the stage it had before (null when it had none).
         */
        TrackingStage report(UUID shipmentId, TrackingStage stage, List<TrackingEvent> events);
        /** Shipments that are no longer on their way stop being followed. */
        int finishClosed();
    }
}
