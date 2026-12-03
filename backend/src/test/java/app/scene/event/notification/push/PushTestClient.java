package app.scene.event.notification.push;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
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
 * A browser for tests: its subscription JSON, and decryption of what the server sent it (RFC 8291
 * from the receiving side), so a test reads the message the phone would show.
 */
public final class PushTestClient {

  private final String endpoint;
  private final KeyPair keys;
  private final byte[] auth;

  private PushTestClient(String endpoint, KeyPair keys, byte[] auth) {
    this.endpoint = endpoint;
    this.keys = keys;
    this.auth = auth;
  }

  public static PushTestClient create(String endpoint) throws Exception {
    byte[] auth = new byte[16];
    new SecureRandom().nextBytes(auth);
    return new PushTestClient(endpoint, P256.generate(), auth);
  }

  public String endpoint() {
    return endpoint;
  }

  /** {@code PushSubscription.toJSON()}. */
  public String json() {
    return "{\"endpoint\":\""
        + endpoint
        + "\",\"keys\":{\"p256dh\":\""
        + Base64Url.encode(P256.raw((ECPublicKey) keys.getPublic()))
        + "\",\"auth\":\""
        + Base64Url.encode(auth)
        + "\"}}";
  }

  public String decrypt(byte[] body) throws Exception {
    ByteBuffer in = ByteBuffer.wrap(body);
    byte[] salt = new byte[16];
    in.get(salt);
    in.getInt();
    byte[] asPublic = new byte[in.get()];
    in.get(asPublic);
    byte[] ciphertext = new byte[in.remaining()];
    in.get(ciphertext);
    byte[] uaPublic = P256.raw((ECPublicKey) keys.getPublic());

    KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
    agreement.init(keys.getPrivate());
    agreement.doPhase(P256.publicKey(asPublic), true);
    byte[] prkKey = hmac(auth, agreement.generateSecret());
    byte[] ikm = expand(prkKey, concat(ascii("WebPush: info\0"), uaPublic, asPublic), 32);
    byte[] prk = hmac(salt, ikm);
    byte[] cek = expand(prk, ascii("Content-Encoding: aes128gcm\0"), 16);
    byte[] nonce = expand(prk, ascii("Content-Encoding: nonce\0"), 12);
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(
        Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
    byte[] padded = cipher.doFinal(ciphertext);
    int end = padded.length - 1;
    while (end > 0 && padded[end] == 0) {
      end--;
    }
    if (padded[end] != 2) {
      throw new IllegalStateException("not a last record");
    }
    return new String(Arrays.copyOf(padded, end), StandardCharsets.UTF_8);
  }

  private static byte[] ascii(String s) {
    return s.getBytes(StandardCharsets.US_ASCII);
  }

  private static byte[] hmac(byte[] key, byte[] data) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  private static byte[] expand(byte[] prk, byte[] info, int length) throws Exception {
    return Arrays.copyOf(hmac(prk, concat(info, new byte[] {1})), length);
  }

  private static byte[] concat(byte[]... parts) {
    int length = 0;
    for (byte[] part : parts) {
      length += part.length;
    }
    ByteBuffer out = ByteBuffer.allocate(length);
    for (byte[] part : parts) {
      out.put(part);
    }
    return out.array();
  }
}
