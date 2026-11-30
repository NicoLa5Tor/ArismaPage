package dev.nortech.norpress.catalogs.adapter;
import dev.nortech.norpress.catalogs.application.CatalogBookService;
import dev.nortech.norpress.shared.adapter.Requires;
import dev.nortech.norpress.shared.domain.Permission;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import dev.nortech.norpress.catalogs.domain.CatalogInfo;
import jakarta.ws.rs.core.MediaType;
import java.util.*;

/** The panel's «Catálogos» section: create, edit and delete catalogs, their cover, and the PDF that becomes their pages. */
@Path("/api/admin/catalogs") @Produces(MediaType.APPLICATION_JSON)
public class AdminCatalogBookResource {
    @Inject CatalogBookService catalogs;

    public record InfoIn(String title, String shortTitle, String summary) {
        CatalogInfo info() { return new CatalogInfo(title, shortTitle, summary); }
    }

    @GET public List<Map<String, Object>> list() { return catalogs.list(false); }

    @Requires(Permission.CATALOG_EDIT) @POST @Consumes(MediaType.APPLICATION_JSON)
    public Map<String, Object> create(InfoIn in) { if (in == null) throw new IllegalArgumentException("Datos requeridos"); return catalogs.create(in.info()); }
    @Requires(Permission.CATALOG_EDIT) @PUT @Path("/{slug}") @Consumes(MediaType.APPLICATION_JSON)
    public Map<String, Object> update(@PathParam("slug") String slug, InfoIn in) { if (in == null) throw new IllegalArgumentException("Datos requeridos"); return catalogs.update(slug, in.info()); }
    @Requires(Permission.CATALOG_EDIT) @PUT @Path("/{slug}/cover") @Consumes({"image/jpeg", "image/png", "image/webp", MediaType.APPLICATION_OCTET_STREAM})
    public Map<String, Object> cover(@PathParam("slug") String slug, byte[] bytes) { return catalogs.setCover(slug, bytes); }
    @Requires(Permission.CATALOG_EDIT) @DELETE @Path("/{slug}")
    public void delete(@PathParam("slug") String slug) { catalogs.delete(slug); }

    /** Answers at once with the catalog marked as processing; its pages change when the PDF is turned into them. */
    @Requires(Permission.CATALOG_EDIT) @PUT @Path("/{slug}/pdf") @Consumes({"application/pdf", MediaType.APPLICATION_OCTET_STREAM})
    public Map<String, Object> pdf(@PathParam("slug") String slug, byte[] bytes) { return catalogs.uploadPdf(slug, bytes); }
}
