package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.ObjectStore;
import dev.nortech.norpress.media.application.StorageBackends;
import dev.nortech.norpress.settings.application.StoreSettingsService;
import dev.nortech.norpress.settings.domain.StorageSettings;
import jakarta.annotation.PreDestroy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import java.net.URI;
import java.util.Objects;
import java.util.Optional;

/**
 * The server's storage comes from the environment (NORPRESS_S3_BUCKET, NORPRESS_S3_ENDPOINT, AWS_* keys: MinIO on the
 * server). The store's cloud storage comes from the panel and is read again at most every few seconds, so a change
 * saved there is used at once by this server and soon by any other.
 */
@ApplicationScoped
public class S3Backends implements StorageBackends {
    static final long READ_EVERY_MS = 15_000;
    @ConfigProperty(name = "norpress.s3.bucket") Optional<String> bucket;
    @ConfigProperty(name = "norpress.s3.endpoint") Optional<String> endpoint;
    @ConfigProperty(name = "norpress.s3.region", defaultValue = "us-east-1") String region;
    @Inject StoreSettingsService settings;

    private S3Bucket server;
    private Snapshot snapshot;

    /** What the panel said the last time it was read, with the client for it. */
    private record Snapshot(long readAt, StorageSettings storage, String secret, S3Bucket cloud) {}

    public boolean serverConfigured() { return bucket.filter(b -> !b.isBlank()).isPresent(); }
    public synchronized ObjectStore server() {
        if (!serverConfigured()) throw new IllegalStateException("Almacenamiento de archivos no configurado");
        if (server == null) {
            var builder = S3Client.builder().region(Region.of(region)).credentialsProvider(DefaultCredentialsProvider.builder().build());
            endpoint.filter(e -> !e.isBlank()).ifPresent(value -> { builder.endpointOverride(URI.create(value)); builder.forcePathStyle(true); });
            server = new S3Bucket(builder.build(), bucket.get());
        }
        return server;
    }

    public Optional<ObjectStore> cloud() { return Optional.ofNullable(current().cloud()); }
    public boolean cloudActive() { var s = current(); return s.storage().active() && s.cloud() != null; }

    public ObjectStore open(Cloud cloud) {
        // R2 takes the region "auto"; the checksums are sent only when an operation needs them, as R2 expects
        var client = S3Client.builder().region(Region.of("auto")).endpointOverride(URI.create(cloud.endpoint())).forcePathStyle(true)
            .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(cloud.accessKeyId(), cloud.secret())))
            .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED).responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED)
            .build();
        return new S3Bucket(client, cloud.bucket());
    }

    public synchronized void refresh() { if (snapshot != null) snapshot = new Snapshot(0, snapshot.storage(), snapshot.secret(), snapshot.cloud()); }

    private synchronized Snapshot current() {
        long now = System.currentTimeMillis();
        if (snapshot != null && now - snapshot.readAt() < READ_EVERY_MS) return snapshot;
        var storage = settings.storage();
        String secret = storage.complete() ? settings.storageSecret() : null;
        S3Bucket cloud = snapshot == null ? null : snapshot.cloud();
        boolean same = snapshot != null && snapshot.storage().equals(storage.activated(snapshot.storage().active())) && Objects.equals(snapshot.secret(), secret);
        if (!same) {
            if (cloud != null) cloud.close();
            cloud = storage.complete() && secret != null ? (S3Bucket) open(new Cloud(storage.endpoint(), storage.bucket(), storage.accessKeyId(), secret)) : null;
        }
        snapshot = new Snapshot(now, storage, secret, cloud);
        return snapshot;
    }

    @PreDestroy synchronized void close() {
        if (server != null) server.close();
        if (snapshot != null && snapshot.cloud() != null) snapshot.cloud().close();
    }
}
