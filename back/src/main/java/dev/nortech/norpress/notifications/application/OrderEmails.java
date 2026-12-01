package dev.nortech.norpress.notifications.application;
import dev.nortech.norpress.fulfillment.application.ShipmentMoved;
import dev.nortech.norpress.fulfillment.domain.FulfillmentStatus;
import dev.nortech.norpress.sales.application.StorefrontOrders;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;

/**
 * Emails that follow an order's delivery: on its way (with the guide), ready to collect at the shop, delivered. The
 * buyer's address comes from the order itself.
 */
@ApplicationScoped
public class OrderEmails {
    @Inject StorefrontOrders orders;
    @Inject NotificationService notifications;
    @Inject dev.nortech.norpress.fulfillment.application.FulfillmentService fulfillment;

    void onShipment(@Observes ShipmentMoved event) {
        if (!event.tell()) return;
        var order = orders.payable(event.orderId()).filter(o -> !o.email().isBlank()).orElse(null);
        if (order == null) return;
        switch (event.to()) {
            case SHIPPED -> notifications.orderShipped(order.email(), order.buyerName(), order.number(), event.carrier(), event.trackingCode(), fulfillment.trackingLink(event.carrier(), event.trackingCode()));
            case PACKED -> { if (event.pickup()) notifications.readyForPickup(order.email(), order.buyerName(), order.number(), link(order.number())); }
            case DELIVERED -> notifications.orderDelivered(order.email(), order.buyerName(), order.number(), link(order.number()));
            default -> { }
        }
    }
    /**
     * The carrier reports a failed delivery or a problem: the team and the shopper hear of it. Waiting at the carrier's
     * office: only the shopper, who has to go and get it.
     */
    void onTracking(@Observes dev.nortech.norpress.fulfillment.application.TrackingAlert alert) {
        var order = orders.payable(alert.orderId()).orElse(null);
        if (order == null) return;
        String kind = switch (alert.stage()) { case ATTEMPT_FAILED -> "failed"; case PICKUP_READY -> "office"; default -> "problem"; };
        String latest = alert.latest() == null || alert.latest().isBlank() ? "" : alert.latest().replaceAll("[.\s]+$", "");
        if (alert.forTheTeam()) {
            String what = "failed".equals(kind) ? "intento de entrega fallido" : "novedad con el envío";
            notifications.storeAlert("Pedido #" + order.number() + ": " + what,
                alert.carrier() + " reporta " + what + " en la guía " + alert.number() + " del pedido #" + order.number() + " (" + order.buyerName() + ")."
                    + (latest.isEmpty() ? "" : " Último movimiento: " + latest + ".") + " Revisa con la transportadora o con el cliente.", alert.orderId());
        }
        if (!order.email().isBlank()) notifications.deliveryUpdate(order.email(), order.buyerName(), order.number(), kind, alert.carrier(), alert.number(), latest, link(order.number()));
    }
    @org.eclipse.microprofile.config.inject.ConfigProperty(name = "norpress.public-url", defaultValue = "http://localhost:8000") String site;
    private String link(String number) { return site.replaceAll("/+$", "") + "/cuenta/pedidos/" + java.net.URLEncoder.encode(number, java.nio.charset.StandardCharsets.UTF_8); }
}
