package dev.nortech.norpress.settings.domain;
import dev.nortech.norpress.shared.domain.Departments;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * Delivery rules. A rate is a fixed amount in pesos plus a percent of what the order's products are worth without tax
 * (after the coupon), as in "$10.000 + 15 %"; its "free from" (null: never free) looks at what the shopper pays for the
 * products, tax included. Each department may have its own rate; a department without one pays the general rate. A
 * department can also be closed: the store does not deliver there. Plus pickup at the shop and the smallest order the
 * store takes. Stores saved before departments existed had a local and a national rate (see fromMap).
 */
public record Shipping(BigDecimal generalRate, BigDecimal generalPercent, BigDecimal generalFreeFrom, Map<String, Rate> departments, boolean pickup, BigDecimal minimumOrder) {
    public static final String KEY = "shipping";
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    /** A new store: one flat rate everywhere, never free, pickup offered and no minimum, until the administrator sets its own. */
    public static final Shipping DEFAULT = new Shipping(new BigDecimal("12000"), BigDecimal.ZERO, null, Map.of(), true, BigDecimal.ZERO);

    /** rate null: the department pays the general rate and its free threshold. ships false: no deliveries there. */
    public record Rate(BigDecimal rate, BigDecimal percent, BigDecimal freeFrom, boolean ships) {
        public Rate {
            rate = amount(rate, "La tarifa", true);
            percent = rate == null ? null : share(percent);
            freeFrom = rate == null ? null : amount(freeFrom, "El valor para envío gratis", true);
        }
        boolean plain() { return ships && rate == null; }
        /** What this rate charges for products worth `net` without tax, rounded to the peso. */
        public BigDecimal cost(BigDecimal net) {
            if (net == null || percent.signum() == 0) return rate;
            return rate.add(net.max(BigDecimal.ZERO).multiply(percent).divide(HUNDRED, 0, RoundingMode.HALF_UP));
        }
    }
    /**
     * What delivery to one department costs for an order; missingForFree is what is left to reach free delivery (null:
     * no free delivery there). rate and percent are the two parts of the price, to explain it.
     */
    public record Quote(String state, String name, boolean ships, BigDecimal cost, BigDecimal rate, BigDecimal percent, BigDecimal freeFrom, BigDecimal missingForFree) {}

    public Shipping {
        generalRate = amount(generalRate, "La tarifa general", false);
        generalPercent = share(generalPercent);
        generalFreeFrom = amount(generalFreeFrom, "El valor para envío gratis", true);
        minimumOrder = amount(minimumOrder, "La compra mínima", true);
        if (minimumOrder == null) minimumOrder = BigDecimal.ZERO;
        var clean = new TreeMap<String, Rate>();
        if (departments != null) departments.forEach((code, rate) -> {
            if (!Departments.exists(code)) throw new IllegalArgumentException("Hay un departamento que no existe: " + code);
            if (rate != null && !rate.plain()) clean.put(code, rate);
        });
        departments = java.util.Collections.unmodifiableMap(clean);
        if (departments.size() == Departments.ALL.size() && departments.values().stream().noneMatch(Rate::ships))
            throw new IllegalArgumentException("Deja al menos un departamento con envío");
    }

    /** The rule a department follows: its own, or the general one. */
    public Rate ruleFor(String state) {
        var own = departments.get(state);
        if (own != null && own.rate() != null) return own;
        return new Rate(generalRate, generalPercent, generalFreeFrom, own == null || own.ships());
    }
    /** Delivery to `state` for products the shopper pays `goods` for (tax included) and that are worth `net` without tax. */
    public Quote quote(String state, BigDecimal goods, BigDecimal net) {
        String code = state == null ? "" : state.trim().toUpperCase(java.util.Locale.ROOT);
        String name = Departments.name(code).orElse(code);
        if (!Departments.exists(code)) return new Quote(code, name, false, null, null, null, null, null);
        var rule = ruleFor(code);
        if (!rule.ships()) return new Quote(code, name, false, null, null, null, null, null);
        boolean free = rule.freeFrom() != null && goods.compareTo(rule.freeFrom()) >= 0;
        BigDecimal missing = rule.freeFrom() == null || free ? null : rule.freeFrom().subtract(goods);
        return new Quote(code, name, true, free ? BigDecimal.ZERO : rule.cost(net), rule.rate(), rule.percent(), rule.freeFrom(), missing);
    }

    /**
     * Reads what the panel saved. A store saved in the old shape (localRate or bogotaRate, nationalRate, freeFromLocal)
     * keeps its prices: the national rate becomes the general one and the local rate that of `localState`, the store's department.
     */
    public static Shipping fromMap(Map<String, Object> m, String localState) {
        if (m == null || m.isEmpty()) return DEFAULT;
        boolean pickup = Conversations.flag(m, "pickup", true);
        BigDecimal minimum = number(m.get("minimumOrder"));
        if (!m.containsKey("generalRate") && m.containsKey("nationalRate")) {
            var departments = new LinkedHashMap<String, Rate>();
            BigDecimal local = number(m.getOrDefault("localRate", m.get("bogotaRate")));
            BigDecimal freeLocal = number(m.containsKey("freeFromLocal") ? m.get("freeFromLocal") : m.get("freeFromBogota"));
            if (Departments.exists(localState) && local != null) departments.put(localState, new Rate(local, null, freeLocal, true));
            return new Shipping(number(m.get("nationalRate")), null, null, departments, pickup, minimum);
        }
        var departments = new LinkedHashMap<String, Rate>();
        if (m.get("departments") instanceof Map<?, ?> d) d.forEach((code, value) -> {
            if (!(value instanceof Map<?, ?> r)) return;
            departments.put(String.valueOf(code), new Rate(number(r.get("rate")), number(r.get("percent")), number(r.get("freeFrom")), !(r.get("ships") instanceof Boolean b) || b));
        });
        return new Shipping(number(m.get("generalRate")), number(m.get("generalPercent")), number(m.get("generalFreeFrom")), departments, pickup, minimum);
    }
    public static Shipping fromMap(Map<String, Object> m) { return fromMap(m, ""); }

    public Map<String, Object> toMap() {
        var out = new LinkedHashMap<String, Object>();
        var d = new LinkedHashMap<String, Object>();
        departments.forEach((code, r) -> { var row = new LinkedHashMap<String, Object>(); row.put("rate", r.rate()); row.put("percent", r.percent()); row.put("freeFrom", r.freeFrom()); row.put("ships", r.ships()); d.put(code, row); });
        out.put("generalRate", generalRate); out.put("generalPercent", generalPercent); out.put("generalFreeFrom", generalFreeFrom); out.put("departments", d); out.put("pickup", pickup); out.put("minimumOrder", minimumOrder);
        return out;
    }
    static BigDecimal number(Object value) {
        if (value == null || value instanceof String s && s.isBlank()) return null;
        try { return new BigDecimal(value.toString().trim()); } catch (NumberFormatException e) { throw new IllegalArgumentException("Escribe los valores en pesos, solo con números"); }
    }
    /** A percent of the products' value, 0 to 100 with up to two decimals (none is 0), always written the same way. */
    private static BigDecimal share(BigDecimal value) {
        if (value == null) return BigDecimal.ZERO;
        if (value.signum() < 0 || value.compareTo(HUNDRED) > 0) throw new IllegalArgumentException("El porcentaje del envío va de 0 a 100");
        var clean = value.setScale(2, RoundingMode.HALF_UP).stripTrailingZeros();
        return clean.scale() < 0 ? clean.setScale(0) : clean;
    }
    private static BigDecimal amount(BigDecimal value, String what, boolean optional) {
        if (value == null) { if (optional) return null; throw new IllegalArgumentException(what + " es obligatoria"); }
        if (value.signum() < 0 || value.compareTo(new BigDecimal("100000000")) > 0) throw new IllegalArgumentException(what + " no es un valor válido");
        return value.setScale(0, RoundingMode.HALF_UP);
    }
}
