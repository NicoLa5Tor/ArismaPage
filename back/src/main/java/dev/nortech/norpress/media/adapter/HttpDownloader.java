package dev.nortech.norpress.media.adapter;
import dev.nortech.norpress.media.application.HistoricalImages;
import jakarta.enterprise.context.ApplicationScoped;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/** Plain web download (http or https only), cut off past the size it may have. */
@ApplicationScoped
public class HttpDownloader implements HistoricalImages.Downloader {
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NORMAL).build();

    public byte[] fetch(String url, int maxBytes) {
        URI uri;
        try { uri = URI.create(url.trim().replace(" ", "%20")); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("La dirección no es válida"); }
        if (!"https".equals(uri.getScheme()) && !"http".equals(uri.getScheme())) throw new IllegalArgumentException("La dirección no es web (http o https)");
        try {
            var response = HTTP.send(HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(30)).header("User-Agent", "NorPress/1.0 (copia de fotos)").GET().build(), HttpResponse.BodyHandlers.ofInputStream());
            try (var in = response.body()) {
                if (response.statusCode() != 200) throw new IllegalArgumentException("El sitio anterior respondió " + response.statusCode());
                var out = new ByteArrayOutputStream();
                byte[] buffer = new byte[64 * 1024];
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    if (out.size() > maxBytes) throw new IllegalArgumentException("Pesa más de " + (maxBytes / 1024 / 1024) + " MB");
                }
                return out.toByteArray();
            }
        } catch (IOException e) { throw new IllegalArgumentException("No se pudo descargar: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage())); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException("Descarga interrumpida", e); }
    }
}
