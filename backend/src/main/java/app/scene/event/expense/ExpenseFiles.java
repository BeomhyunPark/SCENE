package app.scene.event.expense;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * The 정산표 as an Excel file and the receipt photos as one zip (DEC-159). Two sheets: 정산표 (들어온 돈, 나간
 * 돈 by category, 남은 돈, 돌려줄 돈) and 지출 (one line per receipt). Photo names start with the day and the
 * amount so they sort like the list: {@code 2027-02-26_284300원_이마트 원주점.jpg}.
 */
public final class ExpenseFiles {

  private ExpenseFiles() {}

  public record Data(
      ExpenseViews.Settings settings,
      List<ExpenseRow> rows,
      FeeIncome fee,
      Function<UUID, ExpensePhoto> photo) {}

  private static final DateTimeFormatter DAY = DateTimeFormatter.ISO_LOCAL_DATE;

  /** {@code withFee}: the event has 회비 on, so its income is the first line. */
  public static byte[] sheet(Data data, boolean withFee) {
    try (XSSFWorkbook book = new XSSFWorkbook();
        ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      CellStyle money = book.createCellStyle();
      money.setDataFormat(book.createDataFormat().getFormat("#,##0"));
      CellStyle bold = book.createCellStyle();
      Font font = book.createFont();
      font.setBold(true);
      bold.setFont(font);
      CellStyle boldMoney = book.createCellStyle();
      boldMoney.cloneStyleFrom(money);
      boldMoney.setFont(font);

      Sheet summary = book.createSheet("정산표");
      int r = 0;
      long in = 0;
      header(summary, r++, bold, "들어온 돈", "금액");
      if (withFee && data.fee() != null) {
        line(summary, r++, money, "회비 " + data.fee().paidCount() + "명", data.fee().received());
        in += data.fee().received();
      }
      for (ExpenseViews.Income income : data.settings().incomes()) {
        line(summary, r++, money, income.label(), income.amount());
        in += income.amount();
      }
      line(summary, r++, boldMoney, "합계", in);
      r++;
      header(summary, r++, bold, "나간 돈", "금액");
      long out1 = 0;
      for (Map.Entry<String, Long> entry : byCategory(data.rows()).entrySet()) {
        line(summary, r++, money, entry.getKey(), entry.getValue());
        out1 += entry.getValue();
      }
      line(summary, r++, boldMoney, "합계", out1);
      r++;
      line(summary, r++, boldMoney, "남은 돈", in - out1);
      Map<String, Long> owed = owed(data.rows());
      if (!owed.isEmpty()) {
        r++;
        header(summary, r++, bold, "돌려줄 돈", "금액");
        for (Map.Entry<String, Long> entry : owed.entrySet()) {
          line(summary, r++, money, entry.getKey(), entry.getValue());
        }
      }
      summary.setColumnWidth(0, 24 * 256);
      summary.setColumnWidth(1, 16 * 256);

      Sheet list = book.createSheet("지출");
      header(list, 0, bold, "날짜", "가게", "분류", "금액", "낸 사람", "돌려줌", "메모");
      int i = 1;
      for (ExpenseRow row : sorted(data.rows())) {
        Row line = list.createRow(i++);
        line.createCell(0).setCellValue(row.spentOn() == null ? "" : DAY.format(row.spentOn()));
        line.createCell(1).setCellValue(nz(row.store()));
        line.createCell(2).setCellValue(nz(row.category()));
        if (row.amount() != null) {
          line.createCell(3).setCellValue(row.amount());
          line.getCell(3).setCellStyle(money);
        }
        line.createCell(4).setCellValue(row.payer() == null ? "행사 돈" : row.payer());
        line.createCell(5).setCellValue(row.payer() == null ? "" : row.repaid() ? "돌려줌" : "");
        line.createCell(6).setCellValue(nz(row.memo()));
      }
      int[] widths = {12, 28, 10, 14, 12, 8, 30};
      for (int c = 0; c < widths.length; c++) {
        list.setColumnWidth(c, widths[c] * 256);
      }
      book.write(out);
      return out.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The photos still kept, oldest day first. Empty when none is left. */
  public static byte[] photos(Data data) {
    try (ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ZipOutputStream zip = new ZipOutputStream(bytes)) {
      Set<String> used = new HashSet<>();
      for (ExpenseRow row : sorted(data.rows())) {
        if (!row.hasPhoto()) {
          continue;
        }
        ExpensePhoto photo = data.photo().apply(row.id());
        if (photo == null) {
          continue;
        }
        String name = unique(used, photoName(row), extension(photo.mediaType()));
        zip.putNextEntry(new ZipEntry(name));
        zip.write(photo.data());
        zip.closeEntry();
      }
      zip.finish();
      return bytes.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  static String photoName(ExpenseRow row) {
    String day = row.spentOn() == null ? "날짜없음" : DAY.format(row.spentOn());
    String amount = row.amount() == null ? "" : "_" + row.amount() + "원";
    String store =
        row.store() == null ? "" : "_" + row.store().replaceAll("[\\\\/:*?\"<>|]", " ").strip();
    return day + amount + store;
  }

  private static String unique(Set<String> used, String base, String ext) {
    String name = base + ext;
    for (int n = 2; !used.add(name); n++) {
      name = base + " (" + n + ")" + ext;
    }
    return name;
  }

  private static String extension(String mediaType) {
    return switch (mediaType) {
      case "image/png" -> ".png";
      case "image/webp" -> ".webp";
      default -> ".jpg";
    };
  }

  /** Each category's sum, the largest first; a row without one counts as 기타. */
  static Map<String, Long> byCategory(List<ExpenseRow> rows) {
    Map<String, Long> sums = new LinkedHashMap<>();
    for (ExpenseRow row : rows) {
      if (row.amount() != null) {
        sums.merge(row.category() == null ? "기타" : row.category(), (long) row.amount(), Long::sum);
      }
    }
    List<Map.Entry<String, Long>> entries = new ArrayList<>(sums.entrySet());
    entries.sort(Map.Entry.<String, Long>comparingByValue().reversed());
    Map<String, Long> ordered = new LinkedHashMap<>();
    entries.forEach(e -> ordered.put(e.getKey(), e.getValue()));
    return ordered;
  }

  /** What each person who paid first still gets back. */
  static Map<String, Long> owed(List<ExpenseRow> rows) {
    Map<String, Long> owed = new LinkedHashMap<>();
    for (ExpenseRow row : rows) {
      if (row.payer() != null && !row.repaid() && row.amount() != null) {
        owed.merge(row.payer(), (long) row.amount(), Long::sum);
      }
    }
    return owed;
  }

  private static List<ExpenseRow> sorted(List<ExpenseRow> rows) {
    List<ExpenseRow> copy = new ArrayList<>(rows);
    copy.sort(
        java.util.Comparator.comparing(
                ExpenseRow::spentOn,
                java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder()))
            .thenComparing(ExpenseRow::createdAt));
    return copy;
  }

  private static void header(Sheet sheet, int r, CellStyle bold, String... names) {
    Row row = sheet.createRow(r);
    for (int c = 0; c < names.length; c++) {
      row.createCell(c).setCellValue(names[c]);
      row.getCell(c).setCellStyle(bold);
    }
  }

  private static void line(Sheet sheet, int r, CellStyle style, String label, long amount) {
    Row row = sheet.createRow(r);
    row.createCell(0).setCellValue(label);
    row.createCell(1).setCellValue(amount);
    row.getCell(1).setCellStyle(style);
  }

  private static String nz(String text) {
    return text == null ? "" : text;
  }
}
