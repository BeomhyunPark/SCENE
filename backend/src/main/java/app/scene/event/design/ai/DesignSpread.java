package app.scene.event.design.ai;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;

/**
 * The booklet's cover lying open, half done (DEC-190 §15): the poster's picture on the right, which
 * is the front, and on the left only the colors of its near side, blurred, for the picture model to
 * paint over.
 */
final class DesignSpread {

  static final int WIDTH = 2176;
  static final int HEIGHT = 1536;
  private static final int HALF = WIDTH / 2;

  /** The left half is this many pixels wide before it is stretched: colors, no shapes. */
  private static final int BLUR = 4;

  /** The part of the front it is taken from. All of it would draw the main character again. */
  private static final double NEAR = 0.3;

  private DesignSpread() {}

  static byte[] of(byte[] portrait) throws IOException {
    BufferedImage front =
        ImageIO.read(new MemoryCacheImageInputStream(new ByteArrayInputStream(portrait)));
    if (front == null) {
      throw new IOException("not a picture");
    }
    BufferedImage spread = canvas(WIDTH, HEIGHT);
    int near = Math.max(1, (int) (front.getWidth() * NEAR));
    BufferedImage colors = front.getSubimage(0, 0, near, front.getHeight());
    for (int width = HALF / 2; width >= BLUR; width /= 2) {
      colors = draw(canvas(width, width * HEIGHT / HALF), colors, 0, width);
    }
    // Mirrored, so the colors on both sides of the middle line are the same.
    draw(spread, colors, HALF, 0);
    draw(spread, front, HALF, WIDTH);
    return jpeg(spread);
  }

  /**
   * {@code from} over the whole height, from {@code left} to {@code right}; mirrored if swapped.
   */
  private static BufferedImage draw(BufferedImage to, BufferedImage from, int left, int right) {
    Graphics2D pen = to.createGraphics();
    pen.setRenderingHint(
        RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
    pen.drawImage(
        from, left, 0, right, to.getHeight(), 0, 0, from.getWidth(), from.getHeight(), null);
    pen.dispose();
    return to;
  }

  private static BufferedImage canvas(int width, int height) {
    return new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
  }

  private static byte[] jpeg(BufferedImage picture) throws IOException {
    ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    try (MemoryCacheImageOutputStream out = new MemoryCacheImageOutputStream(bytes)) {
      ImageWriteParam quality = writer.getDefaultWriteParam();
      quality.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
      quality.setCompressionQuality(0.92f);
      writer.setOutput(out);
      writer.write(null, new IIOImage(picture, null, null), quality);
    } finally {
      writer.dispose();
    }
    return bytes.toByteArray();
  }
}
