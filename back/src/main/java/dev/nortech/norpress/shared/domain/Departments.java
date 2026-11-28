package dev.nortech.norpress.shared.domain;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/** Colombia's departments with the codes orders and addresses have always used (ISO 3166-2:CO), in the order shoppers read them. */
public final class Departments {
    private Departments() {}
    public static final Map<String, String> ALL;
    static {
        var m = new LinkedHashMap<String, String>();
        String[][] rows = {
            {"CO-DC", "Bogotá, D. C."}, {"CO-AMA", "Amazonas"}, {"CO-ANT", "Antioquia"}, {"CO-ARA", "Arauca"}, {"CO-ATL", "Atlántico"}, {"CO-BOL", "Bolívar"},
            {"CO-BOY", "Boyacá"}, {"CO-CAL", "Caldas"}, {"CO-CAQ", "Caquetá"}, {"CO-CAS", "Casanare"}, {"CO-CAU", "Cauca"}, {"CO-CES", "Cesar"}, {"CO-CHO", "Chocó"},
            {"CO-COR", "Córdoba"}, {"CO-CUN", "Cundinamarca"}, {"CO-GUA", "Guainía"}, {"CO-GUV", "Guaviare"}, {"CO-HUI", "Huila"}, {"CO-LAG", "La Guajira"},
            {"CO-MAG", "Magdalena"}, {"CO-MET", "Meta"}, {"CO-NAR", "Nariño"}, {"CO-NSA", "Norte de Santander"}, {"CO-PUT", "Putumayo"}, {"CO-QUI", "Quindío"},
            {"CO-RIS", "Risaralda"}, {"CO-SAP", "San Andrés y Providencia"}, {"CO-SAN", "Santander"}, {"CO-SUC", "Sucre"}, {"CO-TOL", "Tolima"},
            {"CO-VAC", "Valle del Cauca"}, {"CO-VAU", "Vaupés"}, {"CO-VID", "Vichada"}};
        for (var r : rows) m.put(r[0], r[1]);
        ALL = java.util.Collections.unmodifiableMap(m);
    }
    public static boolean exists(String code) { return code != null && ALL.containsKey(code); }
    /** "Antioquia" for "CO-ANT"; empty when the code is not one of them. */
    public static Optional<String> name(String code) { return Optional.ofNullable(code == null ? null : ALL.get(code.trim().toUpperCase(java.util.Locale.ROOT))); }
}
