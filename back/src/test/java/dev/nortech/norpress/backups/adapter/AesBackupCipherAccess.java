package dev.nortech.norpress.backups.adapter;
import java.util.Base64;
import java.util.Optional;

/** The real cipher with a test key, for tests of other packages. */
public final class AesBackupCipherAccess {
    private AesBackupCipherAccess() {}
    public static AesBackupCipher with(byte[] key) {
        var cipher = new AesBackupCipher();
        cipher.configured = Optional.of(Base64.getEncoder().encodeToString(key));
        return cipher;
    }
}
