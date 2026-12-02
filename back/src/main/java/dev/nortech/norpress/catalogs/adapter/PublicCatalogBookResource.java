package dev.nortech.norpress.catalogs.adapter;
import dev.nortech.norpress.catalogs.application.CatalogBookService;
import dev.nortech.norpress.shared.domain.NotFound;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.*;
import java.util.Locale;
import java.util.UUID;

/** Unauthenticated, read-only catalogs for the store's /catalogos. Files are addressed with ?v=, so they cache for long. */
@Path("/api/public/catalogs") @Produces(MediaType.APPLICATION_JSON)
public class PublicCatalogBookResource {
    @Inject CatalogBookService catalogs;

    @GET public Response list() { return fresh(catalogs.list(true)); }
    @GET @Path("/{slug}") public Response view(@PathParam("slug") String slug) { return fresh(catalogs.published(slug)); }

    @GET @Path("/{slug}/pdf") @Produces("application/pdf")
    public Response pdf(@PathParam("slug") String slug, @jakarta.ws.rs.QueryParam("v") String version) {
        var file = catalogs.pdf(slug);
        // the store always asks with ?v= (the catalog's last change): a new PDF gets a new address, so that one is kept a
        // year; a link shared without it is checked again every day
        var cache = version == null || version.isBlank() ? "public, max-age=86400" : "public, max-age=31536000, immutable";
        return Response.ok(file.bytes(), "application/pdf").header("Content-Disposition", "inline; filename=\"" + slug + ".pdf\"").header("Cache-Control", cache).build();
    }

    @GET @Path("/{slug}/cover") @Produces({"image/jpeg", "image/png", "image/webp"})
    public Response cover(@PathParam("slug") String slug) {
        var file = catalogs.cover(slug);
        return Response.ok(file.bytes(), file.contentType()).header("Cache-Control", "public, max-age=31536000, immutable").build();
    }

    /** p: the whole page; t: its thumbnail. */
    @GET @Path("/pages/{pageId}/{asset}") @Produces({"image/jpeg", "image/png", "image/webp"})
    public Response asset(@PathParam("pageId") UUID pageId, @PathParam("asset") String asset) {
        CatalogBookService.Asset kind;
        try { kind = CatalogBookService.Asset.valueOf(asset.toUpperCase(Locale.ROOT)); } catch (IllegalArgumentException e) { throw new NotFound("Archivo no encontrado"); }
        var file = catalogs.asset(pageId, kind);
        return Response.ok(file.bytes(), file.contentType()).header("Cache-Control", "public, max-age=31536000, immutable").build();
    }

    // edits must show at once: the store asks every time (these answers are small)
    private static Response fresh(Object body) { return Response.ok(body).header("Cache-Control", "no-cache").build(); }
}
