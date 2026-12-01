package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupService;
import dev.nortech.norpress.settings.domain.BackupPolicy;
import dev.nortech.norpress.settings.domain.MirrorSettings;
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

    public record MirrorInput(Boolean enabled, String target, String endpoint, String bucket, String accessKeyId, String secret) {}
    /** Where the second copy of the files goes: the store's server or another S3 storage (checked before saving). */
    @PUT @Path("/mirror") public BackupService.Status saveMirror(MirrorInput in) {
        if (in == null) throw new IllegalArgumentException("Faltan los datos de la copia");
        MirrorSettings.Target target;
        try { target = MirrorSettings.Target.valueOf(in.target() == null ? "SERVER" : in.target().toUpperCase(Locale.ROOT)); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("Destino inválido"); }
        boolean custom = target == MirrorSettings.Target.CUSTOM;
        var value = new MirrorSettings(Boolean.TRUE.equals(in.enabled()), target, custom ? in.endpoint() : "", custom ? in.bucket() : "", custom ? in.accessKeyId() : "");
        return backups.saveMirror(value, in.secret(), actor());
    }
    @POST @Path("/mirror/run") public BackupService.Status mirrorNow() { return backups.startMirror(actor()); }
    /** The encrypted copy, as stored. Opening it needs the server's key (see README). */
    @GET @Path("/{id}/file") @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response file(@PathParam("id") UUID id) {
        var file = backups.file(id);
        return Response.ok(file.bytes(), MediaType.APPLICATION_OCTET_STREAM)
            .header("Content-Disposition", "attachment; filename=\"" + backups.fileName(id) + "\"").header("Cache-Control", "no-store").build();
    }
    private UUID actor() { return (UUID) context.getProperty("adminUser"); }
}
