package dev.nortech.norpress.backups.adapter;
import dev.nortech.norpress.backups.application.BackupPorts.BackupCipher;
import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import javax.crypto.Cipher;
import javax.crypto.CipherOutputStream;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;

/**
 * AES-256-GCM with the server's key (NORPRESS_SECRETS_KEY, the same that protects the saved credentials). The file is
 * "NPB1", the 12-byte nonce, then the encrypted dump with its 16-byte tag at the end; back/scripts/descifrar-respaldo.cjs
 * opens it.
 */
@ApplicationScoped
public class AesBackupCipher implements BackupCipher {
    static final byte[] MAGIC = "NPB1".getBytes(StandardCharsets.US_ASCII);
    private static final SecureRandom RANDOM = new SecureRandom();
    @ConfigProperty(name = "norpress.secrets.key") Optional<String> configured;

    public void encrypt(Path plain, Path sealed) {
        try {
            byte[] nonce = new byte[12]; RANDOM.nextBytes(nonce);
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(), new GCMParameterSpec(128, nonce));
            try (OutputStream out = Files.newOutputStream(sealed)) {
                out.write(MAGIC); out.write(nonce);
                try (var encrypted = new CipherOutputStream(out, cipher)) { Files.copy(plain, encrypted); }
            }
        } catch (IOException | GeneralSecurityException e) { throw new IllegalStateException("No se pudo cifrar el respaldo", e); }
    }
    private SecretKeySpec key() {
        byte[] bytes;
        try { bytes = Base64.getDecoder().decode(configured.map(String::trim).orElse("")); } catch (IllegalArgumentException e) { bytes = new byte[0]; }
        if (bytes.length != 32) throw new IllegalStateException("Falta la llave del servidor (NORPRESS_SECRETS_KEY) para cifrar el respaldo");
        return new SecretKeySpec(bytes, "AES");
    }
}
