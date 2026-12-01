package dev.nortech.norpress.checkout.application;
import dev.nortech.norpress.catalog.application.SellableProducts;
import dev.nortech.norpress.catalog.domain.PageSections;
import dev.nortech.norpress.checkout.domain.Buyer;
import dev.nortech.norpress.checkout.domain.CartPricing;
import dev.nortech.norpress.checkout.domain.CartPricing.Delivery;
import dev.nortech.norpress.customers.application.CustomerDirectory;
import dev.nortech.norpress.customers.application.ShopperPorts.Shopper;
import dev.nortech.norpress.identity.application.IdentityPorts.Secrets;
import dev.nortech.norpress.notifications.application.NotificationService;
import dev.nortech.norpress.notifications.domain.Templates;
import dev.nortech.norpress.promotions.application.CouponRedemption;
import dev.nortech.norpress.promotions.domain.Redemption;
import dev.nortech.norpress.sales.application.OrderPlacement;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.Shipping;
import dev.nortech.norpress.shared.domain.Conflict;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.*;

/**
 * From a cart to an order. The browser only says which products, how many and which coupon; prices, tax, discounts,
 * delivery and availability are worked out here, and again when the order is placed, so a stale cart never buys at an
 * old price. Shoppers pay with the one method the store has active.
 */
@ApplicationScoped
public class CheckoutService {
    /** What the checkout page needs to draw itself. payment is null when the store has no method ready. */
    public record Options(Map<String, Object> shipping, Method payment) {}
    public record Method(String code, String label, boolean test) {}
    /** A priced cart. couponError explains why the code given does not apply (the cart is then priced without it). */
    /** shipping: what delivery to the chosen department costs and how far free delivery is; null without a department (pickup, or none chosen yet). */
    public record Quote(CartPricing cart, String couponError, boolean freeShippingCoupon, Shipping.Quote shipping, @com.fasterxml.jackson.annotation.JsonIgnore UUID couponId) {}
    /** number and key are what the shopper keeps to follow and pay the order. */
    public record Placed(String number, String key, BigDecimal total, boolean test) {}

    @Inject SellableProducts catalog;
    @Inject StoreSettingsService settings;
    @Inject CouponRedemption coupons;
    @Inject CustomerDirectory customers;
    @Inject OrderPlacement placement;
    @Inject Secrets secrets;
    @Inject NotificationService notifications;
    Clock clock = Clock.systemUTC();

    public Options options() {
        var test = settings.payments().test();
        var payment = settings.activeGateway().map(g -> new Method(g.code().db(), g.code().label, test && g.code().hasEnvironments())).orElse(null);
        return new Options(settings.shipping().toMap(), payment);
    }

    /**
     * email lets the per-customer limit of a coupon be checked; it may be null on the cart page. state is the department
     * a HOME delivery goes to: without it the cart is priced without delivery (the cart page before one is chosen).
     */
    public Quote quote(List<CartPricing.Requested> lines, Delivery delivery, String state, String couponCode, String email) {
        var ids = lines == null ? List.<UUID>of() : lines.stream().filter(Objects::nonNull).map(CartPricing.Requested::productId).filter(Objects::nonNull).distinct().limit(CartPricing.MAX_LINES + 1L).toList();
        boolean storeSellsOnline = settings.pageSections().of(PageSections.Section.BUY) != PageSections.Visibility.HIDE;
        var items = new HashMap<UUID, CartPricing.Item>();
        catalog.find(ids).forEach((id, s) -> {
            boolean buy = s.buyChoice() == PageSections.Visibility.INHERIT ? storeSellsOnline : s.buyChoice() == PageSections.Visibility.SHOW;
            items.put(id, new CartPricing.Item(id, s.slug(), s.title(), s.sku(), s.netPrice(), s.onSale(), s.taxPercent(), s.availability().maxQuantity(), buy && s.netPrice() != null, s.imageId(), s.imageUrl(), s.imageUploaded()));
        });
        var rules = settings.shipping();
        var cart = CartPricing.price(lines, items, rules.minimumOrder());

        String couponError = null; boolean freeShipping = false; UUID couponId = null;
        if (couponCode != null && !couponCode.isBlank()) {
            var counting = cart.lines().stream().filter(CartPricing.Line::counts).map(l -> new Redemption.CartLine(l.productId(), l.quantity(), l.total(), l.taxPercent(), l.onSale())).toList();
            try {
                var applied = coupons.apply(couponCode, counting, email);
                cart = cart.withDiscount(applied.code(), applied.byLine());
                freeShipping = applied.freeShipping(); couponId = applied.couponId();
            } catch (IllegalArgumentException e) { couponError = e.getMessage(); }
        }
        Shipping.Quote shipping = null;
        if (delivery == Delivery.PICKUP) {
            if (!rules.pickup()) throw new IllegalArgumentException("La recogida en tienda no está disponible");
            cart = cart.withShipping(delivery, BigDecimal.ZERO);
        } else if (delivery == Delivery.HOME && state != null && !state.isBlank()) {
            shipping = rules.quote(state, cart.payableGoods(), cart.payableNet());
            // no deliveries there: the cart stays priced without delivery and the order is refused (see place)
            if (shipping.ships()) cart = cart.withShipping(delivery, freeShipping ? BigDecimal.ZERO : shipping.cost());
        }
        return new Quote(cart, couponError, freeShipping, shipping, couponId);
    }

    /**
     * `to`: who receives it and the delivery details of the saved address (null for pickup). site is the store's own
     * address, for the link in the confirmation email. requestKey names this try at placing the order: the same try
     * sent again (a double click, a network retry) gets the order the first one made, not a second one.
     */
    @Transactional
    public Placed place(List<CartPricing.Requested> lines, Buyer buyer, Buyer.Destination to, String couponCode, Optional<Shopper> shopper, String site, String requestKey) {
        if (buyer == null) throw new IllegalArgumentException("Faltan tus datos");
        String key = requestKey == null || requestKey.isBlank() || requestKey.length() > 80 ? null : requestKey.trim();
        var before = placement.placedBefore(shopper.map(Shopper::accountId).orElse(null), key);
        if (before.isPresent()) return new Placed(before.get().number(), null, before.get().total(), before.get().test());
        coupons.hold(couponCode);
        var gateway = settings.activeGateway().orElseThrow(() -> new Conflict("La tienda no está recibiendo pagos en este momento. Escríbenos por WhatsApp y te ayudamos a completar la compra."));
        boolean test = settings.payments().test() && gateway.code().hasEnvironments();
        var store = settings.profile();
        var delivery = buyer.pickup() ? Delivery.PICKUP : Delivery.HOME;
        var quote = quote(lines, delivery, buyer.pickup() ? null : buyer.state(), couponCode, buyer.email());
        if (quote.couponError() != null) throw new IllegalArgumentException("Cupón: " + quote.couponError());
        var cart = quote.cart();
        if (quote.shipping() != null && !quote.shipping().ships())
            throw new Conflict("No hacemos envíos a " + quote.shipping().name() + ". Elige otra dirección" + (settings.shipping().pickup() ? " o recoge en la tienda." : "."));
        String problem = cart.firstProblem();
        if (problem != null) throw new Conflict(problem);

        UUID customerId = shopper.filter(s -> s.email().equalsIgnoreCase(buyer.email())).map(Shopper::customerId)
            .orElseGet(() -> customers.ensure(buyer.email(), buyer.firstName(), buyer.lastName(), buyer.phone(), buyer.documentType(), buyer.documentNumber(), buyer.company()));
        var orderLines = cart.lines().stream().filter(CartPricing.Line::counts)
            .map(l -> new OrderPlacement.NewLine(l.productId(), l.sku(), l.title(), l.quantity(), l.unitNet(), l.subtotalNet(), l.discountNet(), l.tax(), l.taxPercent())).toList();
        var discount = cart.coupon() == null ? null : new OrderPlacement.NewDiscount(quote.couponId(), cart.coupon(), cart.discountNet(), cart.discount().subtract(cart.discountNet()));
        String shippingMethod = delivery == Delivery.PICKUP ? "local_pickup" : cart.shipping().signum() == 0 ? "free_shipping" : "flat_rate";
        String shippingLabel = delivery == Delivery.PICKUP ? "Recoger en tienda " + store.name() + (store.localCity().isEmpty() ? "" : ", " + store.localCity())
            : (cart.shipping().signum() == 0 ? "Envío gratis a " : "Envío a ") + quote.shipping().name();
        String orderKey = secrets.token();
        var placed = placement.place(new OrderPlacement.NewOrder(customerId, shopper.map(Shopper::accountId).orElse(null), buyer.billing(), buyer.shipping(to), buyer.note(), orderLines, discount,
            shippingMethod, shippingLabel, cart.shipping(), cart.subtotalNet(), cart.discountNet(), cart.tax(), cart.total(), gateway.code().db(), gateway.code().label, test, secrets.digest(orderKey),
            clock.instant().plus(Duration.ofHours(settings.checkout().unpaidHours())), key));
        var emailLines = cart.lines().stream().filter(CartPricing.Line::counts).map(l -> new Templates.Line(l.title(), l.quantity(), l.total())).toList();
        String number = java.net.URLEncoder.encode(placed.number(), java.nio.charset.StandardCharsets.UTF_8);
        // an order of an account is followed signed in; the key link is only for an order without one
        String link = shopper.isPresent() ? site + "/cuenta/pedidos/" + number : site + "/pedido/" + number + "?clave=" + java.net.URLEncoder.encode(orderKey, java.nio.charset.StandardCharsets.UTF_8);
        notifications.orderPlaced(buyer.email(), buyer.fullName(), placed.number(), emailLines, cart.discount(), cart.shipping(), cart.total(), gateway.code().label, link, test);
        return new Placed(placed.number(), orderKey, cart.total(), test);
    }
}
