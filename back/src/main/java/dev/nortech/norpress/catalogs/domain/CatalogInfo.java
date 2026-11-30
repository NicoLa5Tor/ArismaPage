package dev.nortech.norpress.catalogs.domain;

/**
 * What a catalog says about itself: its title, one or two words for the big word behind the shelf, and one line about
 * what is inside. Spaces are trimmed and repeated ones joined.
 */
public record CatalogInfo(String title, String shortTitle, String summary) {
    public static final int MAX_TITLE = 120, MAX_SHORT = 20, MAX_SUMMARY = 200;

    public CatalogInfo {
        title = clean(title);
        shortTitle = clean(shortTitle);
        summary = clean(summary);
        if (title.length() < 3) throw new IllegalArgumentException("Escribe el nombre del catálogo (mínimo 3 caracteres)");
        if (title.length() > MAX_TITLE) throw new IllegalArgumentException("El nombre admite máximo " + MAX_TITLE + " caracteres");
        if (shortTitle.isEmpty()) throw new IllegalArgumentException("Escribe la palabra corta que se ve detrás de la estantería");
        if (shortTitle.length() > MAX_SHORT) throw new IllegalArgumentException("La palabra corta admite máximo " + MAX_SHORT + " caracteres");
        if (summary.length() > MAX_SUMMARY) throw new IllegalArgumentException("La descripción admite máximo " + MAX_SUMMARY + " caracteres");
    }

    private static String clean(String value) { return value == null ? "" : value.strip().replaceAll("\\s+", " "); }
}
