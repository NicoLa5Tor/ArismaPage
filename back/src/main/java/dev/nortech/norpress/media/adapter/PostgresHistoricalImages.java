package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.HistoricalImages;
import dev.nortech.norpress.shared.adapter.Jdbc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import javax.sql.DataSource;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class PostgresHistoricalImages implements HistoricalImages.Repository {
    @Inject DataSource db;

    public int count() { return Jdbc.with(db, c -> Jdbc.count(c, "SELECT count(*) FROM product_image WHERE object_key IS NULL AND original_url IS NOT NULL")).intValue(); }
    public List<HistoricalImages.Pending> all() {
        return Jdbc.with(db, c -> Jdbc.list(c, "SELECT i.id,i.product_id,p.title,i.original_url FROM product_image i JOIN product p ON p.id=i.product_id"
            + " WHERE i.object_key IS NULL AND i.original_url IS NOT NULL ORDER BY p.created_at,i.position,i.id")).stream()
            .map(r -> new HistoricalImages.Pending((UUID) r.get("id"), (UUID) r.get("productId"), (String) r.get("title"), ((String) r.get("originalUrl")).trim())).toList();
    }
    /** Only a photo that still has no file of its own gets this one; its original address stays for reference. */
    public boolean attach(UUID imageId, String objectKey, String contentType, int byteSize) {
        return Jdbc.with(db, c -> {
            int changed = Jdbc.update(c, "UPDATE product_image SET object_key=?,content_type=?,byte_size=? WHERE id=? AND object_key IS NULL", objectKey, contentType, byteSize, imageId);
            // the product counts as changed, so the store's search picks up the photo's new address on its next pass
            if (changed == 1) Jdbc.update(c, "UPDATE product SET updated_at=now() WHERE id=(SELECT product_id FROM product_image WHERE id=?)", imageId);
            return changed;
        }) == 1;
    }
}
