package dev.nortech.norpress.catalogs.domain;
import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;

/** The catalog's address in the store (/catalogos/{slug}), made from its title. */
public final class CatalogSlug {
    public static final int MAX = 60;
    private CatalogSlug() {}

    /** Lower case, without accents, words joined by hyphens; `taken` makes it unique with -2, -3… */
    public static String of(String title, Predicate<String> taken) {
        String base = Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
            .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (base.length() > MAX) base = base.substring(0, MAX).replaceAll("-+$", "");
        if (base.isEmpty()) base = "catalogo";
        String slug = base;
        for (int n = 2; taken.test(slug); n++) slug = base + "-" + n;
        return slug;
    }
}
