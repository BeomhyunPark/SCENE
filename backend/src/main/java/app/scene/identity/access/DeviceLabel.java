package app.scene.identity.access;

import java.util.Locale;

/**
 * A short name for a browser, such as {@code Windows · Chrome}, from its User-Agent (DEC-161). It
 * is a hint for the person reading an alert, never a check.
 */
final class DeviceLabel {

  static final String UNKNOWN = "알 수 없는 기기";

  private DeviceLabel() {}

  static String of(String userAgent) {
    if (userAgent == null || userAgent.isBlank()) {
      return UNKNOWN;
    }
    String ua = userAgent.toLowerCase(Locale.ROOT);
    String system = system(ua);
    String browser = browser(ua);
    if (system == null && browser == null) {
      return UNKNOWN;
    }
    if (system == null) {
      return browser;
    }
    return browser == null ? system : system + " · " + browser;
  }

  private static String system(String ua) {
    if (ua.contains("iphone")) {
      return "iPhone";
    }
    if (ua.contains("ipad")) {
      return "iPad";
    }
    if (ua.contains("android")) {
      return "Android";
    }
    if (ua.contains("windows")) {
      return "Windows";
    }
    if (ua.contains("mac os") || ua.contains("macintosh")) {
      return "Mac";
    }
    if (ua.contains("cros")) {
      return "ChromeOS";
    }
    if (ua.contains("linux")) {
      return "Linux";
    }
    return null;
  }

  private static String browser(String ua) {
    if (ua.contains("kakaotalk")) {
      return "카카오톡";
    }
    if (ua.contains("naver")) {
      return "네이버";
    }
    if (ua.contains("whale")) {
      return "웨일";
    }
    if (ua.contains("samsungbrowser")) {
      return "삼성 인터넷";
    }
    if (ua.contains("edg/") || ua.contains("edga/") || ua.contains("edgios/")) {
      return "Edge";
    }
    if (ua.contains("firefox/") || ua.contains("fxios/")) {
      return "Firefox";
    }
    if (ua.contains("chrome/") || ua.contains("crios/")) {
      return "Chrome";
    }
    if (ua.contains("safari/")) {
      return "Safari";
    }
    return null;
  }
}
