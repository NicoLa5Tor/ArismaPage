package dev.nortech.norpress.catalogs.domain;
import static org.junit.jupiter.api.Assertions.*;
import java.util.Set;
import org.junit.jupiter.api.Test;

class CatalogDomainTest {
    @Test void slugIsTheTitleWithoutAccentsAndUnique() {
        assertEquals("laminas-y-mapas-2024", CatalogSlug.of("  Láminas y mapas (2024)! ", s -> false));
        assertEquals("sellos-3", CatalogSlug.of("Sellos", Set.of("sellos", "sellos-2")::contains));
        assertEquals("catalogo", CatalogSlug.of("¡¿?!", s -> false));
        assertTrue(CatalogSlug.of("a".repeat(100), s -> false).length() <= CatalogSlug.MAX);
    }

    @Test void infoIsTrimmedAndChecked() {
        var info = new CatalogInfo("  Juegos   de mesa ", " Juegos ", " Para jugar  en familia ");
        assertEquals("Juegos de mesa", info.title());
        assertEquals("Juegos", info.shortTitle());
        assertEquals("Para jugar en familia", info.summary());
        assertThrows(IllegalArgumentException.class, () -> new CatalogInfo("ab", "x", ""));
        assertThrows(IllegalArgumentException.class, () -> new CatalogInfo("Juegos", " ", ""));
        assertThrows(IllegalArgumentException.class, () -> new CatalogInfo("Juegos", "x".repeat(21), ""));
        assertThrows(IllegalArgumentException.class, () -> new CatalogInfo("Juegos", "x", "y".repeat(201)));
    }
}
