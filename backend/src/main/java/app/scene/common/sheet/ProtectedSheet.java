package app.scene.common.sheet;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.security.GeneralSecurityException;
import java.util.List;
import org.apache.poi.poifs.crypt.EncryptionInfo;
import org.apache.poi.poifs.crypt.EncryptionMode;
import org.apache.poi.poifs.crypt.Encryptor;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFRow;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * One sheet of text cells, saved as an .xlsx that Excel opens only with the password (ECMA-376
 * agile encryption, AES-256). Every cell is text, so a phone number or "=1+2" stays as typed. The
 * header row is bold and frozen. The password is used once and never kept.
 */
public final class ProtectedSheet {

  public static final String CONTENT_TYPE =
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  /** Shortest password a file takes. */
  public static final int PASSWORD_MIN = 6;

  public static final int PASSWORD_MAX = 64;

  public static final int PURPOSE_MAX = 100;

  private ProtectedSheet() {}

  /** Refuses a blank purpose or a password outside 6–64 characters with 400 VALIDATION_FAILED. */
  public static void check(String purpose, String password) {
    if (purpose == null
        || purpose.isBlank()
        || purpose.strip().length() > PURPOSE_MAX
        || password == null
        || password.length() < PASSWORD_MIN
        || password.length() > PASSWORD_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
  }

  /** {@code widths} are in characters, one per column, or empty for the default. */
  public static byte[] write(
      String sheetName, List<List<String>> rows, List<Integer> widths, String password) {
    if (password == null || password.length() < PASSWORD_MIN) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    try (XSSFWorkbook book = new XSSFWorkbook()) {
      XSSFSheet sheet = book.createSheet(sheetName);
      CellStyle text = book.createCellStyle();
      text.setDataFormat(book.createDataFormat().getFormat("@"));
      CellStyle header = book.createCellStyle();
      header.cloneStyleFrom(text);
      Font bold = book.createFont();
      bold.setBold(true);
      header.setFont(bold);
      for (int r = 0; r < rows.size(); r++) {
        XSSFRow row = sheet.createRow(r);
        List<String> cells = rows.get(r);
        for (int c = 0; c < cells.size(); c++) {
          String value = cells.get(c);
          if (value == null || value.isEmpty()) {
            continue;
          }
          XSSFCell cell = row.createCell(c);
          cell.setCellStyle(r == 0 ? header : text);
          cell.setCellValue(value);
        }
      }
      if (!rows.isEmpty()) {
        sheet.createFreezePane(0, 1);
      }
      for (int c = 0; c < widths.size(); c++) {
        Integer width = widths.get(c);
        if (width != null && width > 0) {
          sheet.setColumnWidth(c, Math.min(width, 100) * 256);
        }
      }
      ByteArrayOutputStream plain = new ByteArrayOutputStream();
      book.write(plain);
      return encrypt(plain.toByteArray(), password);
    } catch (IOException | GeneralSecurityException e) {
      throw new IllegalStateException("protected sheet failed", e);
    }
  }

  private static byte[] encrypt(byte[] xlsx, String password)
      throws IOException, GeneralSecurityException {
    try (POIFSFileSystem fs = new POIFSFileSystem()) {
      EncryptionInfo info = new EncryptionInfo(EncryptionMode.agile);
      Encryptor encryptor = info.getEncryptor();
      encryptor.confirmPassword(password);
      try (OutputStream out = encryptor.getDataStream(fs)) {
        out.write(xlsx);
      }
      ByteArrayOutputStream file = new ByteArrayOutputStream();
      fs.writeFilesystem(file);
      return file.toByteArray();
    }
  }
}
