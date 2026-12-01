package dev.nortech.norpress.media.application;
import java.util.Optional;

/**
 * The two places the store's files can live: the server's own storage (set in its environment) and the store's cloud
 * storage (Cloudflare R2, set from the panel). The store uses the cloud one once its files were moved there.
 */
public interface StorageBackends {
    /** Where the cloud storage is and how to sign in to it (the secret opened). */
    record Cloud(String endpoint, String bucket, String accessKeyId, String secret) {}

    /** The server's own storage. Throws when the server has none. */
    ObjectStore server();
    /** Whether the server has its own storage configured. */
    boolean serverConfigured();
    /** The store's cloud storage as saved in the panel; empty while it is incomplete. */
    Optional<ObjectStore> cloud();
    /** A cloud storage with the given details, to check them before they are saved. */
    ObjectStore open(Cloud cloud);
    /** True when the store already moved its files to the cloud and uses it. */
    boolean cloudActive();
    /** Forget what was read from the panel, after it changed. */
    void refresh();
}
