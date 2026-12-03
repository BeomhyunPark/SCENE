package app.scene.event.notification.push;

import java.util.Base64;

/** Unpadded base64url, the encoding of VAPID keys and of browser subscription keys. */
final class Base64Url {

  private Base64Url() {}

  static String encode(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  /** Accepts padded or unpadded base64url. Throws {@link IllegalArgumentException} otherwise. */
  static byte[] decode(String text) {
    return Base64.getUrlDecoder().decode(text);
  }
}
