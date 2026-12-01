package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupService;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import dev.nortech.norpress.shared.adapter.Requires;
import dev.nortech.norpress.shared.domain.Permission;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.DayOfWeek;
import java.util.Locale;
import java.util.UUID;

/** Ajustes → Archivos y respaldos: when the database is copied, how many copies stay, "Respaldar ahora" and downloads. */
@Path("/api/admin/backups") @Produces(MediaType.APPLICATION_JSON) @Consumes(MediaType.APPLICATION_JSON) @Requires(Permission.SETTINGS_MANAGE)
public class AdminBackupResource {
    @Inject BackupService backups;
    @Context ContainerRequestContext context;

    public record Input(Boolean enabled, String frequency, String day, Integer hour, Integer keepRecent, Integer keepMonthly) {}

    @GET public BackupService.Status get() { return backups.status(); }
    @PUT public BackupService.Status save(Input in) {
        if (in == null) throw new IllegalArgumentException("Faltan los datos de los respaldos");
        BackupPolicy.Frequency frequency; DayOfWeek day;
        try {
            frequency = BackupPolicy.Frequency.valueOf(in.frequency() == null ? "DAILY" : in.frequency().toUpperCase(Locale.ROOT));
            day = DayOfWeek.valueOf(in.day() == null ? "SUNDAY" : in.day().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) { throw new IllegalArgumentException("Frecuencia o día inválidos"); }
        var policy = new BackupPolicy(Boolean.TRUE.equals(in.enabled()), frequency, day, in.hour() == null ? 3 : in.hour(),
            in.keepRecent() == null ? 7 : in.keepRecent(), in.keepMonthly() == null ? 3 : in.keepMonthly());
        return backups.save(policy, actor());
    }
    @POST @Path("/run") public BackupService.Status run() { return backups.startNow(actor()); }
    /** The encrypted copy, as stored. Opening it needs the server's key (see README). */
    @GET @Path("/{id}/file") @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response file(@PathParam("id") UUID id) {
        var file = backups.file(id);
        return Response.ok(file.bytes(), MediaType.APPLICATION_OCTET_STREAM)
            .header("Content-Disposition", "attachment; filename=\"" + backups.fileName(id) + "\"").header("Cache-Control", "no-store").build();
    }
    private UUID actor() { return (UUID) context.getProperty("adminUser"); }
}
