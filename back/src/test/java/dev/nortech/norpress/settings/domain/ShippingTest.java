package dev.nortech.norpress.settings.domain;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ShippingTest {
    static BigDecimal n(String v) { return new BigDecimal(v); }
    static final Shipping RULES = new Shipping(n("15000"), null, Map.of(
        "CO-DC", new Shipping.Rate(n("9000"), n("150000"), true),
        "CO-ANT", new Shipping.Rate(n("12000"), null, true),
        "CO-SAP", new Shipping.Rate(null, null, false)), true, n("30000"));

    @Test void aDepartmentPaysItsOwnRateOrTheGeneralOne() {
        assertEquals(n("9000"), RULES.quote("CO-DC", n("80000")).cost());
        assertEquals(n("12000"), RULES.quote("co-ant", n("80000")).cost(), "codes are read however they are written");
        var other = RULES.quote("CO-NAR", n("80000"));
        assertEquals(n("15000"), other.cost());
        assertEquals("Nariño", other.name());
        assertNull(other.missingForFree(), "no free delivery there");
    }
    @Test void freeFromIsPerDepartment() {
        assertEquals(BigDecimal.ZERO, RULES.quote("CO-DC", n("150000")).cost());
        assertEquals(n("70000"), RULES.quote("CO-DC", n("80000")).missingForFree());
        assertEquals(n("12000"), RULES.quote("CO-ANT", n("900000")).cost(), "Antioquia has no free delivery");
    }
    @Test void aClosedDepartmentGetsNoDelivery() {
        var q = RULES.quote("CO-SAP", n("80000"));
        assertFalse(q.ships());
        assertNull(q.cost());
        assertFalse(RULES.quote("CO-XX", n("80000")).ships(), "an unknown department is not delivered to");
    }
    @Test void roundTripsThroughStorageAndDropsRowsThatSayNothing() {
        assertEquals(RULES, Shipping.fromMap(RULES.toMap()));
        var plain = new Shipping(n("15000"), null, Map.of("CO-HUI", new Shipping.Rate(null, n("99999"), true)), true, null);
        assertTrue(plain.departments().isEmpty(), "a row on the general rate with deliveries on is the default");
    }
    @Test void refusesWhatCannotBeRight() {
        assertThrows(IllegalArgumentException.class, () -> new Shipping(null, null, Map.of(), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, Map.of("CO-ZZ", new Shipping.Rate(n("1"), null, true)), true, null));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, Map.of("CO-DC", new Shipping.Rate(n("-1"), null, true)), true, null));
        var closed = new LinkedHashMap<String, Shipping.Rate>();
        dev.nortech.norpress.shared.domain.Departments.ALL.keySet().forEach(c -> closed.put(c, new Shipping.Rate(null, null, false)));
        assertThrows(IllegalArgumentException.class, () -> new Shipping(n("1000"), null, closed, true, null), "at least one department keeps deliveries");
    }
    @Test void shippingSavedBeforeDepartmentsKeepsItsPrices() {
        var old = Shipping.fromMap(Map.of("bogotaRate", 11046, "nationalRate", 15000, "freeFromBogota", 150000, "pickup", true, "minimumOrder", 50000), "CO-DC");
        assertEquals(n("11046"), old.quote("CO-DC", n("100000")).cost());
        assertEquals(BigDecimal.ZERO, old.quote("CO-DC", n("150000")).cost());
        assertEquals(n("15000"), old.quote("CO-ANT", n("150000")).cost());
        assertEquals(n("50000"), old.minimumOrder());
        var noArea = Shipping.fromMap(Map.of("localRate", 9000, "nationalRate", 15000), "");
        assertEquals(n("15000"), noArea.quote("CO-DC", n("1000")).cost(), "without a department of its own the store charges everyone the general rate");
    }
}
