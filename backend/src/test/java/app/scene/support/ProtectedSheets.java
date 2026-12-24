package app.scene.support;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import org.apache.poi.poifs.crypt.Decryptor;
import org.apache.poi.poifs.crypt.EncryptionInfo;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Downloads the password-protected .xlsx files (#1406) and reads them back in tests. */
public final class ProtectedSheets {

  public static final String PURPOSE = "명단 확인";
  public static final String PASSWORD = "test-1234";
  public static final String BODY =
      "{\"purpose\":\"" + PURPOSE + "\",\"password\":\"" + PASSWORD + "\"}";

  private ProtectedSheets() {}

  /** Adds the purpose and password a download needs. */
  public static MockHttpServletRequestBuilder withPassword(MockHttpServletRequestBuilder request) {
    return request.contentType(MediaType.APPLICATION_JSON).content(BODY);
  }

  /** Decrypts with {@link #PASSWORD}; every row is as wide as the header. */
  public static List<List<String>> rows(byte[] file) {
    try (POIFSFileSystem fs = new POIFSFileSystem(new ByteArrayInputStream(file))) {
      Decryptor decryptor = Decryptor.getInstance(new EncryptionInfo(fs));
      if (!decryptor.verifyPassword(PASSWORD)) {
        throw new AssertionError("the file does not open with the test password");
      }
      try (InputStream data = decryptor.getDataStream(fs);
          XSSFWorkbook book = new XSSFWorkbook(data)) {
        Sheet sheet = book.getSheetAt(0);
        int width = sheet.getRow(0) == null ? 0 : sheet.getRow(0).getLastCellNum();
        List<List<String>> rows = new ArrayList<>();
        for (int r = 0; r <= sheet.getLastRowNum(); r++) {
          Row row = sheet.getRow(r);
          int cells = Math.max(width, row == null ? 0 : row.getLastCellNum());
          List<String> line = new ArrayList<>();
          for (int c = 0; c < cells; c++) {
            Cell cell = row == null ? null : row.getCell(c);
            line.add(cell == null ? "" : cell.getStringCellValue());
          }
          rows.add(line);
        }
        return rows;
      }
    } catch (IOException | GeneralSecurityException e) {
      throw new AssertionError("not a protected sheet", e);
    }
  }

  /** The rows as RFC 4180 text with CRLF, for tests that compare lines. */
  public static String csv(byte[] file) {
    StringBuilder out = new StringBuilder();
    for (List<String> row : rows(file)) {
      for (int i = 0; i < row.size(); i++) {
        if (i > 0) {
          out.append(',');
        }
        String value = row.get(i);
        boolean quote =
            value.indexOf(',') >= 0
                || value.indexOf('"') >= 0
                || value.indexOf('\r') >= 0
                || value.indexOf('\n') >= 0;
        out.append(quote ? '"' + value.replace("\"", "\"\"") + '"' : value);
      }
      out.append("\r\n");
    }
    return out.toString();
  }
}
