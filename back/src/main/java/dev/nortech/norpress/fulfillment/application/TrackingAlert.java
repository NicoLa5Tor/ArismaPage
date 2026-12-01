package dev.nortech.norpress.fulfillment.application;
import dev.nortech.norpress.fulfillment.domain.TrackingStage;
import java.util.UUID;

/**
 * A followed guide just entered a stage someone has to act on (a failed delivery, a problem, waiting at the carrier's
 * office). Fired once per change, so other modules (emails) can tell the team and the shopper. `latest` is the
 * carrier's newest movement, possibly empty.
 */
public record TrackingAlert(UUID orderId, TrackingStage stage, String carrier, String number, String latest) {
    /** The stages that are worth a message. */
    public static boolean worth(TrackingStage stage) {
        return stage == TrackingStage.ATTEMPT_FAILED || stage == TrackingStage.EXCEPTION || stage == TrackingStage.PICKUP_READY;
    }
    /** Failed or problem: the team has to look at it too (waiting at the office is only the shopper's errand). */
    public boolean forTheTeam() { return stage == TrackingStage.ATTEMPT_FAILED || stage == TrackingStage.EXCEPTION; }
}
