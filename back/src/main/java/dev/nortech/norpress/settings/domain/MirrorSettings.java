package dev.nortech.norpress.settings.domain;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Where the store keeps a second copy of its files, outside its cloud storage: on its own server (the default) or in
 * another S3 compatible storage of its choice (another R2 account, Backblaze B2, Amazon S3…). The secret key of that
 * other storage is sealed apart. Once a day the new files are copied there; nothing is deleted there until 30 days after
 * it disappeared from the cloud storage.
 */
public record MirrorSettings(boolean enabled, Target target, String endpoint, String bucket, String accessKeyId) {
    public static final String KEY = "file_mirror";
    public enum Target { SERVER, CUSTOM }
    public static final MirrorSettings DEFAULT = new MirrorSettings(false, Target.SERVER, "", "", "");

    public MirrorSettings {
        if (target == null) target = Target.SERVER;
        var storage = new StorageSettings(endpoint, bucket, accessKeyId, false);
        endpoint = storage.endpoint(); bucket = storage.bucket(); accessKeyId = storage.accessKeyId();
        if (target == Target.CUSTOM && !storage.complete()) throw new IllegalArgumentException("Escribe la dirección, el bucket y el Access Key ID del otro almacenamiento");
    }
    public static MirrorSettings fromMap(Map<String, Object> m) {
        if (m == null || m.isEmpty()) return DEFAULT;
        try {
            return new MirrorSettings(Boolean.TRUE.equals(m.get("enabled")), Target.valueOf(String.valueOf(m.getOrDefault("target", "SERVER")).toUpperCase(Locale.ROOT)),
                text(m, "endpoint"), text(m, "bucket"), text(m, "accessKeyId"));
        } catch (IllegalArgumentException e) { return DEFAULT; }
    }
    public Map<String, Object> toMap() {
        var out = new LinkedHashMap<String, Object>();
        out.put("enabled", enabled); out.put("target", target.name()); out.put("endpoint", endpoint); out.put("bucket", bucket); out.put("accessKeyId", accessKeyId);
        return out;
    }
    private static String text(Map<String, Object> m, String key) { Object v = m.get(key); return v == null ? "" : v.toString(); }
}
