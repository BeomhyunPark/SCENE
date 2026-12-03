package app.scene.event.notification.push;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Message encryption for web push (RFC 8291 with the {@code aes128gcm} content coding of RFC 8188),
 * one record. Only the browser that made the subscription can read the message; the push service
 * sees ciphertext. JDK crypto only.
 */
final class WebPushEncryption {

  /** Record size written in the header. One record holds the whole (small) message. */
  static final int RECORD_SIZE = 4096;

  /** Plaintext bigger than this does not fit one record (16-byte tag, 1-byte delimiter). */
  static final int MAX_PLAINTEXT = RECORD_SIZE - 16 - 1 - 86;

  private static final SecureRandom RANDOM = new SecureRandom();

  private WebPushEncryption() {}

  /** Encrypts with a fresh server key pair and salt. */
  static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret)
      throws GeneralSecurityException {
    byte[] salt = new byte[16];
    RANDOM.nextBytes(salt);
    return encrypt(plaintext, uaPublic, authSecret, P256.generate(), salt);
  }

  /** Encrypts with the given server key pair and salt (fixed in the RFC 8291 test). */
  static byte[] encrypt(
      byte[] plaintext, byte[] uaPublic, byte[] authSecret, KeyPair server, byte[] salt)
      throws GeneralSecurityException {
    if (plaintext.length > MAX_PLAINTEXT) {
      throw new GeneralSecurityException("push message too large");
    }
    if (authSecret.length != 16 || salt.length != 16) {
      throw new GeneralSecurityException("auth secret and salt are 16 bytes");
    }
    ECPublicKey ua = P256.publicKey(uaPublic);
    byte[] asPublic = P256.raw((ECPublicKey) server.getPublic());

    KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
    agreement.init(server.getPrivate());
    agreement.doPhase(ua, true);
    byte[] ecdhSecret = agreement.generateSecret();

    byte[] prkKey = hmac(authSecret, ecdhSecret);
    byte[] keyInfo =
        concat(
            "WebPush: info".getBytes(StandardCharsets.US_ASCII),
            new byte[] {0},
            uaPublic,
            asPublic);
    byte[] ikm = expand(prkKey, keyInfo, 32);
    byte[] prk = hmac(salt, ikm);
    byte[] cek =
        expand(
            prk,
            concat(
                "Content-Encoding: aes128gcm".getBytes(StandardCharsets.US_ASCII), new byte[] {0}),
            16);
    byte[] nonce =
        expand(
            prk,
            concat("Content-Encoding: nonce".getBytes(StandardCharsets.US_ASCII), new byte[] {0}),
            12);

    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(
        Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
    // The last (only) record ends with the 0x02 delimiter and no padding.
    byte[] ciphertext = cipher.doFinal(concat(plaintext, new byte[] {2}));

    ByteBuffer header = ByteBuffer.allocate(16 + 4 + 1 + asPublic.length);
    header.put(salt).putInt(RECORD_SIZE).put((byte) asPublic.length).put(asPublic);
    return concat(header.array(), ciphertext);
  }

  private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  /** HKDF-Expand for a length up to 32 (one block). */
  private static byte[] expand(byte[] prk, byte[] info, int length)
      throws GeneralSecurityException {
    return Arrays.copyOf(hmac(prk, concat(info, new byte[] {1})), length);
  }

  private static byte[] concat(byte[]... parts) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (byte[] part : parts) {
      out.writeBytes(part);
    }
    return out.toByteArray();
  }
}
