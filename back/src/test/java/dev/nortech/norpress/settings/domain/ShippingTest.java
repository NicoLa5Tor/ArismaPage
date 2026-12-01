package dev.nortech.norpress.settings.domain;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ShippingTest {
    static BigDecimal n(String v) { return new BigDecimal(v); }
    static Shipping.Rate fixed(String rate, String freeFrom) { return new Shipping.Rate(n(rate), null, freeFrom == null ? null : n(freeFrom), true); }
    static final Shipping RULES = new Shipping(n("15000"), null, null, Map.of(
        "CO-DC", fixed("9000", "150000"),
        "CO-ANT", fixed("12000", null),
        "CO-SAP", new Shipping.Rate(null, null, null, false)), true, n("30000"));
    /** Some of Arisma's rules: a fixed amount plus a percent of the products without tax; Bogotá is free from $150.000. */
    static final Shipping ARISMA = new Shipping(n("20000"), n("15"), null, Map.of(
        "CO-DC", new Shipping.Rate(n("0"), n("15"), n("150000"), true),
        "CO-ANT", new Shipping.Rate(n("10000"), n("15"), null, true),
        "CO-AMA", new Shipping.Rate(n("250000"), n("30"), null, true)), true, n("65000"));

    @Test void aDepartmentPaysItsOwnRateOrTheGeneralOne() {
        assertEquals(n("9000"), RULES.quote("CO-DC", n("80000"), n("67227")).cost());
        assertEquals(n("12000"), RULES.quote("co-ant", n("80000"), n("67227")).cost(), "codes are read however they are written");
        var other = RULES.quote("CO-NAR", n("80000"), n("67227"));
        assertEquals(n("15000"), other.cost());
        assertEquals("Nariño", other.name());
        assertNull(other.missingForFree(), "no free delivery there");
    }
    @Test void aPercentIsTakenFromTheProductsWithoutTax() {
        // $119.000 with tax are $100.000 without it: Antioquia charges $10.000 + 15 % of $100.000
        var antioquia = ARISMA.quote("CO-ANT", n("119000"), n("100000"));
        assertEquals(n("25000"), antioquia.cost());
        assertEquals(n("10000"), antioquia.rate());
        assertEquals(n("15"), antioquia.percent());
        assertEquals(n("280000"), ARISMA.quote("CO-AMA", n("119000"), n("100000")).cost());
        assertEquals(n("35000"), ARISMA.quote("CO-TOL", n("119000"), n("100000")).cost(), "the general rate also has its percent");
        assertEquals(n("11500"), ARISMA.quote("CO-ANT", n("1"), n("10000")).cost());
        assertEquals(n("10001"), ARISMA.quote("CO-ANT", n("1"), n("3.34")).cost(), "rounded to the peso");
    }
    @Test void bogotaIsFreeFromItsThresholdWithTaxIncluded() {
        assertEquals(n("18908"), ARISMA.quote("CO-DC", n("149999"), n("126050.42")).cost(), "15 % of what the products are worth without tax");
        assertEquals(n("1"), ARISMA.quote("CO-DC", n("149999"), n("126050.42")).missingForFree());
        assertEquals(BigDecimal.ZERO, ARISMA.quote("CO-DC", n("150000"), n("126050.42")).cost());
    }
    @Test void freeFromIsPerDepartment() {
        assertEquals(BigDecimal.ZERO, RULES.quote("CO-DC", n("150000"), n("126050")).cost());
        assertEquals(n("70000"), RULES.quote("CO-DC", n("80000"), n("67227")).missingForFree());
        assertEquals(n("12000"), RULES.quote("CO-ANT", n("900000"), n("756302")).cost(), "Antioquia has no free delivery");
    }
    @Test void aClosedDepartmentGetsNoDelivery() {
        var q = RULES.quote("CO-SAP", n("80000"), n("67227"));
        assertFalse(q.ships());
        assertNull(q.cost());
        assertFalse(RULES.quote("CO-XX", n("80000"), n("67227")).ships(), "an unknown department is not delivered to");
    }
    @Test void roundTripsThroughStorageAndDropsRowsThatSayNothing() {
        assertEquals(RULES, Shipping.fromMap(RULES.toMap()));
        assertEquals(ARISMA, Shipping.fromMap(ARISMA.toMap()));
        assertEquals(ARISMA, Shipping.fromMap(Map.of("generalRate", 20000, "generalPercent", "15.00", "departments", Map.of(
            "CO-DC", Map.of("rate", 0, "percent", 15, "freeFrom", 150000),
            "CO-ANT", Map.of("rate", 10000, "percent", 15.0),
            "CO-AMA", Map.of("rate", 250000, "percent", 30)), "pickup", true, "minimumOrder", 65000)), "a percent is the same however it is written");
        var plain = new Shipping(n("15000"), null, null, Map.of("CO-HUI", new Shipping.Rate(null, n("10"), n("99999"), true)), true, null);
        assertTrue(plain.departments().isEmpty(), "a row on the general rate with deliveries on is the default");
        assertEquals(BigDecimal.ZERO, RULES.generalPercent(), "rules saved without percents charge none");
    }
    @Test void refusesWhatCannotBeRight() {
        assertThrows(IllegalArgumentException.class, () -> new Shipping(null, null, null, Map.of(), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, null, Map.of("CO-ZZ", fixed("1", null)), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, null, Map.of("CO-DC", fixed("-1", null)), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), n("101"), null, Map.of(), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping.Rate(n("1000"), n("-1"), null, true));
        var closed = new LinkedHashMap<String, Shipping.Rate>();
        dev.nortech.norpress.shared.domain.Departments.ALL.keySet().forEach(c -> closed.put(c, new Shipping.Rate(null, null, null, false)));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, null, closed, true, null), "at least one department keeps deliveries");
    }
    @Test void shippingSavedBeforeDepartmentsKeepsItsPrices() {
        var old = Shipping.fromMap(Map.of("bogotaRate", 11046, "nationalRate", 15000, "freeFromBogota", 150000, "pickup", true, "minimumOrder", 50000), "CO-DC");
        assertEquals(n("11046"), old.quote("CO-DC", n("100000"), n("84034")).cost());
        assertEquals(BigDecimal.ZERO, old.quote("CO-DC", n("150000"), n("126050")).cost());
        assertEquals(n("15000"), old.quote("CO-ANT", n("150000"), n("126050")).cost());
        assertEquals(n("50000"), old.minimumOrder());
        var noArea = Shipping.fromMap(Map.of("localRate", 9000, "nationalRate", 15000), "");
        assertEquals(n("15000"), noArea.quote("CO-DC", n("1000"), n("840")).cost(), "without a department of its own the store charges everyone the general rate");
    }
}
