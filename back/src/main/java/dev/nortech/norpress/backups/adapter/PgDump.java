package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupPorts.DatabaseDump;
import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * pg_dump of the store's own database (the same address and user the server connects with), custom format: compressed
 * and restored with pg_restore. The connection goes in PG* variables, so the password never shows in the process list.
 * NORPRESS_BACKUPS_PG_DUMP names another program for local work (it must write the dump to its standard output).
 */
@ApplicationScoped
public class PgDump implements DatabaseDump {
    @ConfigProperty(name = "quarkus.datasource.jdbc.url") String url;
    @ConfigProperty(name = "quarkus.datasource.username") String user;
    @ConfigProperty(name = "quarkus.datasource.password", defaultValue = "") String password;
    @ConfigProperty(name = "norpress.backups.pg-dump", defaultValue = "pg_dump") String program;
    static final long MINUTES = 30;

    public void dumpTo(Path file) {
        var target = URI.create(url.replaceFirst("^jdbc:", ""));
        var command = new ArrayList<>(List.of(program, "--format=custom", "--no-owner", "--no-privileges"));
        var builder = new ProcessBuilder(command).redirectOutput(file.toFile());
        var env = builder.environment();
        env.put("PGHOST", target.getHost());
        env.put("PGPORT", String.valueOf(target.getPort() > 0 ? target.getPort() : 5432));
        env.put("PGDATABASE", target.getPath().replaceFirst("^/", ""));
        env.put("PGUSER", user);
        env.put("PGPASSWORD", password);
        Path errors = null;
        try {
            errors = Files.createTempFile("pg_dump-", ".log");
            builder.redirectError(errors.toFile());
            var process = builder.start();
            if (!process.waitFor(MINUTES, TimeUnit.MINUTES)) { process.destroyForcibly(); throw new IllegalStateException("pg_dump tardó más de " + MINUTES + " minutos"); }
            if (process.exitValue() != 0) {
                String said = Files.readString(errors, StandardCharsets.UTF_8).strip();
                throw new IllegalStateException("pg_dump terminó con error" + (said.isEmpty() ? "" : ": " + (said.length() > 300 ? said.substring(0, 300) : said)));
            }
            if (Files.size(file) == 0) throw new IllegalStateException("pg_dump no escribió nada");
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo ejecutar pg_dump: " + e.getMessage(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); throw new IllegalStateException("El respaldo se interrumpió", e);
        } finally {
            if (errors != null) try { Files.deleteIfExists(errors); } catch (IOException ignored) { }
        }
    }
}
