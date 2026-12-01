package dev.nortech.norpress.settings.domain;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * The store's own cloud storage (Cloudflare R2 or any S3 compatible service) for its files and its database backups.
 * The secret key is not here: it is sealed apart. `active` says the store already moved its files there and uses it; until
 * then the files stay in the server's storage. Endpoint is the S3 address of the account, for R2
 * https://<account id>.r2.cloudflarestorage.com.
 */
public record StorageSettings(String endpoint, String bucket, String accessKeyId, boolean active) {
    public static final String KEY = "storage";
    public static final StorageSettings DEFAULT = new StorageSettings("", "", "", false);
    private static final Pattern BUCKET = Pattern.compile("[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]");
    private static final Pattern ACCOUNT = Pattern.compile("[a-f0-9]{32}");

    public StorageSettings {
        endpoint = endpointOf(endpoint);
        bucket = bucket == null ? "" : bucket.trim();
        accessKeyId = accessKeyId == null ? "" : accessKeyId.trim();
        if (!bucket.isEmpty() && !BUCKET.matcher(bucket).matches()) throw new IllegalArgumentException("El nombre del bucket va en minúsculas, números, puntos o guiones (3 a 63)");
        if (accessKeyId.length() > 128 || !accessKeyId.matches("[A-Za-z0-9]*")) throw new IllegalArgumentException("El Access Key ID solo lleva letras y números");
    }
    /** Endpoint, bucket and key id are all there (the secret is checked apart). */
    public boolean complete() { return !endpoint.isEmpty() && !bucket.isEmpty() && !accessKeyId.isEmpty(); }
    public StorageSettings activated(boolean on) { return new StorageSettings(endpoint, bucket, accessKeyId, on); }

    /** An R2 account id (32 hex characters) becomes its address; any other value must be an https address (http on localhost). */
    static String endpointOf(String value) {
        String v = value == null ? "" : value.trim().replaceAll("/+$", "");
        if (v.isEmpty()) return "";
        if (ACCOUNT.matcher(v.toLowerCase()).matches()) return "https://" + v.toLowerCase() + ".r2.cloudflarestorage.com";
        try {
            var uri = URI.create(v);
            // plain http only for a storage on this same machine (local work)
            boolean local = "http".equals(uri.getScheme()) && ("127.0.0.1".equals(uri.getHost()) || "localhost".equals(uri.getHost()));
            if (!("https".equals(uri.getScheme()) || local) || uri.getHost() == null || uri.getHost().isBlank() || v.length() > 200) throw new IllegalArgumentException();
            return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Escribe el ID de la cuenta de Cloudflare o la dirección S3 completa (https://…)");
        }
    }

    public static StorageSettings fromMap(Map<String, Object> m) {
        if (m == null || m.isEmpty()) return DEFAULT;
        try { return new StorageSettings(text(m, "endpoint"), text(m, "bucket"), text(m, "accessKeyId"), Boolean.TRUE.equals(m.get("active"))); }
        catch (IllegalArgumentException e) { return DEFAULT; }
    }
    public Map<String, Object> toMap() {
        var out = new LinkedHashMap<String, Object>();
        out.put("endpoint", endpoint); out.put("bucket", bucket); out.put("accessKeyId", accessKeyId); out.put("active", active);
        return out;
    }
    private static String text(Map<String, Object> m, String key) { Object v = m.get(key); return v == null ? "" : v.toString(); }
}
