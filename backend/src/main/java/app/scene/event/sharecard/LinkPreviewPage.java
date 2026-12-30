package app.scene.event.sharecard;

import org.springframework.web.util.HtmlUtils;

/**
 * The page a messenger's link reader gets instead of the app (DEC-174). Only the tags it reads, the
 * same ones as {@code frontend/index.html}, with the event's own words. No {@code og:url}, as
 * there.
 */
final class LinkPreviewPage {

  /** The SCENE picture of {@code index.html}, for an event without a poster. */
  static final String DEFAULT_IMAGE = "/icons/share-1.jpg";

  private LinkPreviewPage() {}

  static String html(ShareCard card, String origin) {
    boolean poster = card.posterId() != null;
    String image =
        origin
            + (poster ? "/api/v1/public/posters/" + card.posterId() + "/card.jpg" : DEFAULT_IMAGE);
    StringBuilder html = new StringBuilder("<!doctype html>\n<html lang=\"ko\">\n<head>\n");
    html.append("<meta charset=\"UTF-8\" />\n");
    html.append("<title>").append(escape(card.title())).append("</title>\n");
    html.append("<meta name=\"robots\" content=\"noindex\" />\n");
    property(html, "og:type", "website");
    property(html, "og:site_name", "SCENE");
    property(html, "og:title", card.title());
    if (card.description() != null) {
      property(html, "og:description", card.description());
    }
    property(html, "og:image", image);
    property(html, "og:image:width", "1200");
    property(html, "og:image:height", poster ? "600" : "630");
    property(html, "og:image:alt", card.title());
    html.append("<meta name=\"twitter:card\" content=\"summary_large_image\" />\n");
    return html.append("</head>\n<body></body>\n</html>\n").toString();
  }

  private static void property(StringBuilder html, String name, String value) {
    html.append("<meta property=\"")
        .append(name)
        .append("\" content=\"")
        .append(escape(value))
        .append("\" />\n");
  }

  private static String escape(String text) {
    return HtmlUtils.htmlEscape(text, "UTF-8");
  }
}
