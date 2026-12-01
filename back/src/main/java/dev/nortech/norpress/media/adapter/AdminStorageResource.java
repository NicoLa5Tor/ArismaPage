package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.StorageService;
import dev.nortech.norpress.shared.adapter.Requires;
import dev.nortech.norpress.shared.domain.Permission;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import java.util.UUID;

/** Ajustes → Archivos y respaldos: the store's cloud storage (R2) and moving its files there. */
@Path("/api/admin/storage") @Produces(MediaType.APPLICATION_JSON) @Consumes(MediaType.APPLICATION_JSON) @Requires(Permission.SETTINGS_MANAGE)
public class AdminStorageResource {
    @Inject StorageService storage;
    @Context ContainerRequestContext context;

    public record Input(String endpoint, String bucket, String accessKeyId, String secret) {}

    @GET public StorageService.Status get() { return storage.status(); }
    /** Saved only when a file could be written, read and deleted with these details. */
    @PUT public StorageService.Status save(Input in) {
        if (in == null) throw new IllegalArgumentException("Faltan los datos del almacenamiento");
        return storage.save(in.endpoint(), in.bucket(), in.accessKeyId(), in.secret(), (UUID) context.getProperty("adminUser"));
    }
    /** Copies every file to the cloud storage in the background and switches the store to it when all are there. */
    @POST @Path("/copy") public StorageService.Status copy() { return storage.startCopy(); }

    @Inject dev.nortech.norpress.media.application.HistoricalImageService historical;
    /** Product photos still loading from the previous site, and how bringing them goes. */
    @GET @Path("/historical-images") public dev.nortech.norpress.media.application.HistoricalImageService.Status historical() { return historical.status(); }
    /** Brings them into the store's storage in the background; the panel asks for the status meanwhile. */
    @POST @Path("/historical-images") public dev.nortech.norpress.media.application.HistoricalImageService.Status bring() { return historical.start(); }
}
