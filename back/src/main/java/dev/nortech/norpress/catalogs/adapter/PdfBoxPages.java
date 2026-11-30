package dev.nortech.norpress.catalogs.adapter;
import dev.nortech.norpress.catalogs.application.CatalogBookPorts.PdfPages;
import jakarta.enterprise.context.ApplicationScoped;
import java.awt.Image;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;

/** Renders PDF pages with PDFBox: a JPEG of each page and its thumbnail. */
@ApplicationScoped
public class PdfBoxPages implements PdfPages {
    private static final float QUALITY = 0.86f, THUMB_QUALITY = 0.78f;

    public double ratio(byte[] pdf) {
        try (PDDocument document = load(pdf)) {
            if (document.getNumberOfPages() == 0) throw new IllegalArgumentException("El PDF no tiene páginas");
            var box = document.getPage(0).getCropBox();
            boolean turned = document.getPage(0).getRotation() % 180 != 0;
            double ratio = turned ? box.getWidth() / box.getHeight() : box.getHeight() / box.getWidth();
            return Math.round(ratio * 10000) / 10000.0;
        } catch (IOException e) { throw new IllegalArgumentException("No se pudo leer el PDF. Revisa que abra bien y vuelve a subirlo.", e); }
    }

    public void render(byte[] pdf, int width, int thumbWidth, PageSink sink) {
        try (PDDocument document = load(pdf)) {
            var renderer = new PDFRenderer(document);
            for (int i = 0; i < document.getNumberOfPages(); i++) {
                var page = document.getPage(i);
                boolean turned = page.getRotation() % 180 != 0;
                float pageWidth = turned ? page.getCropBox().getHeight() : page.getCropBox().getWidth();
                BufferedImage image = renderer.renderImage(i, width / pageWidth, ImageType.RGB);
                sink.accept(i, new Rendered(jpeg(image, QUALITY), jpeg(scale(image, thumbWidth), THUMB_QUALITY), "image/jpeg"));
            }
        } catch (IOException e) { throw new IllegalArgumentException("No se pudo leer el PDF. Revisa que abra bien y vuelve a subirlo.", e); }
    }

    private static PDDocument load(byte[] pdf) throws IOException {
        try { return Loader.loadPDF(pdf); }
        catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) { throw new IllegalArgumentException("El PDF tiene contraseña: súbelo sin protección", e); }
    }

    private static BufferedImage scale(BufferedImage image, int width) {
        int height = Math.max(1, Math.round(image.getHeight() * (float) width / image.getWidth()));
        var out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.drawImage(image.getScaledInstance(width, height, Image.SCALE_SMOOTH), 0, 0, null);
        g.dispose();
        return out;
    }

    private static byte[] jpeg(BufferedImage image, float quality) throws IOException {
        var writer = ImageIO.getImageWritersByFormatName("jpg").next();
        var params = writer.getDefaultWriteParam();
        params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        params.setCompressionQuality(quality);
        var bytes = new ByteArrayOutputStream();
        try (var out = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(out);
            writer.write(null, new IIOImage(image, null, null), params);
        } finally { writer.dispose(); }
        return bytes.toByteArray();
    }
}
