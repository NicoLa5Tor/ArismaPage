package dev.nortech.norpress.settings.domain;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class StoreProfileTest {
    static StoreProfile shop(String city, String state) {
        return new StoreProfile("Juguetería Norte", "Norte", "Norte S.A.S.", "900.123.456-7", "Carrera 7 No. 10-20", "local 2", city, state, "+57 300 123 4567", "601 555 0101", "Ventas@Norte.co",
            List.of("Lunes a sábado de 9 a 6", " "), "https://norte.co", "https://norte.co/terminos", "https://norte.co/datos", "#0A7F5A");
    }
    @Test void cleansWhatTheAdministratorTypes() {
        var p = shop("Medellín", "co-ant");
        assertEquals("573001234567", p.whatsapp());
        assertEquals("300 123 4567", p.whatsappLabel());
        assertEquals("ventas@norte.co", p.email());
        assertEquals("#0a7f5a", p.color());
        assertEquals("Norte", p.shortName());
        assertEquals("Solo", new StoreProfile("Solo", "", "", "", "", "", "", "", "", "", "", List.of(), "", "", "", "").shortName(), "no short name: the name");
        assertEquals(List.of("Lunes a sábado de 9 a 6"), p.hours());
        assertEquals("Carrera 7 No. 10-20, local 2, Medellín", p.pickupLine());
        assertEquals("Juguetería Norte · Carrera 7 No. 10-20, Medellín · WhatsApp 300 123 4567", p.signature());
    }
    @Test void roundTripsThroughStorage() { var p = shop("Cali", "CO-VAC"); assertEquals(p, StoreProfile.fromMap(p.toMap())); }
    @Test void refusesWhatWouldBreakAPageOrAnEmail() {
        assertThrows(IllegalArgumentException.class, () -> new StoreProfile(" ", "", "", "", "", "", "", "", "", "", "", List.of(), "", "", "", ""));
        assertThrows(IllegalArgumentException.class, () -> new StoreProfile("<b>x</b>", "", "", "", "", "", "", "", "", "", "", List.of(), "", "", "", ""));
        assertThrows(IllegalArgumentException.class, () -> new StoreProfile("X", "", "", "", "", "", "", "", "", "", "", List.of(), "javascript:alert(1)", "", "", ""));
        assertThrows(IllegalArgumentException.class, () -> new StoreProfile("X", "", "", "", "", "", "", "Bogotá", "", "", "", List.of(), "", "", "", ""));
        assertThrows(IllegalArgumentException.class, () -> new StoreProfile("X", "", "", "", "", "", "", "", "", "", "", List.of(), "", "", "", "red"));
    }
}
