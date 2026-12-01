package dev.nortech.norpress.media.application;
import java.util.List;
import java.util.UUID;

/** Ports for bringing the photos that still load from the store's previous site into its own storage. */
public final class HistoricalImages {
    private HistoricalImages() {}

    /** A photo with no file of its own yet: where it is today. */
    public record Pending(UUID imageId, UUID productId, String productTitle, String url) {}

    public interface Repository {
        /** How many photos still load from their original address. */
        int count();
        /** All of them, oldest products first. */
        List<Pending> all();
        /** The photo now has its own file; false when someone gave it one meanwhile (nothing changes). */
        boolean attach(UUID imageId, String objectKey, String contentType, int byteSize);
    }
    /** Downloads a file from the web, at most `maxBytes` (more is an error). */
    public interface Downloader { byte[] fetch(String url, int maxBytes); }
}
