package app.scene.event.rostersheet.chat;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/**
 * What the model may see of the sheet (#856). The screen sends the shape of the sheet it shows:
 * column letters, labels, types, a value summary per column and a few sample rows. The screen
 * already leaves out what must not go out; this class applies the same rules again, so a value the
 * rules forbid never reaches the model even if the screen sent it:
 *
 * <ul>
 *   <li>the name, free text and memo columns ({@code person}, {@code text}, {@code memo}) and any
 *       column whose label names personal or sensitive information (연락처, 주소, 생년월일, the fieldPrivacy
 *       keywords…) keep their letter and label only;
 *   <li>an operator column ({@code sheet}) keeps its values only while it has at most {@value
 *       #SHEET_DISTINCT_MAX} different ones (a short code such as O/X), and any column only while
 *       it has at most {@value #VALUES_MAX} short ones;
 *   <li>a choice value "기타: …" (what a participant typed for 기타) becomes "기타";
 *   <li>a sample cell keeps a value only when that value is in its column's kept summary; the name
 *       becomes 참가자1, 참가자2….
 * </ul>
 *
 * Formulas are computed by the screen on the real data; the model only writes them.
 */
final class SheetContext {

  static final int COLUMNS_MAX = 150;
  static final int VALUES_MAX = 30;
  static final int VALUE_LENGTH_MAX = 40;
  static final int SHEET_DISTINCT_MAX = 10;
  static final int SAMPLES_MAX = 5;
  static final int LABEL_MAX = 100;
  static final int ROWS_MAX = 100_000;
  static final int TABS_MAX = 20;
  static final int TAB_NAME_MAX = 50;

  static final String HIDDEN = "(비공개)";
  static final String OTHER = "기타";
  private static final java.util.regex.Pattern OTHER_TEXT =
      java.util.regex.Pattern.compile("기타\\s*[:：].*", java.util.regex.Pattern.DOTALL);

  /** Types whose values never go out. */
  static final Set<String> PRIVATE_TYPES = Set.of("person", "text", "memo");

  static final Set<String> TYPES =
      Set.of(
          "person",
          "choice",
          "multi",
          "text",
          "category",
          "number",
          "date",
          "group",
          "room",
          "status",
          "memo",
          "sheet",
          "edited");

  /**
   * Labels that name personal or sensitive information: names, contacts, addresses, birth dates,
   * and the keywords of frontend/src/ai/fieldPrivacy (keep the two lists together).
   */
  static final List<String> PRIVATE_LABELS =
      List.of(
          "이름", "성명", "연락처", "전화", "휴대폰", "핸드폰", "이메일", "메일", "주소", "메모", "생년월일", "생일", "보호자", "주민",
          "외국인등록", "여권", "운전면허", "계좌", "카드번호", "신용카드", "신분증", "건강", "질병", "병력", "지병", "복용약", "약복용",
          "약물", "알레르기", "장애", "정신", "임신", "종교", "신앙", "정치", "정당", "노조", "성생활", "성적지향", "범죄", "전과");

  record Value(String value, int count) {}

  /**
   * {@code options}: every value the column can take when the app fixes them (현재 상태's 미도착 · 도착 예정 ·
   * 도착, a choice question's options; #869), so a count by value misses none. Null when none or when
   * the column's values do not go out.
   */
  record Column(
      String letter,
      String label,
      String type,
      List<Value> values,
      int blank,
      int distinct,
      List<String> options) {

    Column(String letter, String label, String type, List<Value> values, int blank, int distinct) {
      this(letter, label, type, values, blank, distinct, null);
    }

    boolean valuesKept() {
      return values != null;
    }
  }

  private final int participantRows;
  private final int operatorRows;
  private final List<Column> columns;
  private final List<List<String>> samples;
  private final List<String> tabs;

  private SheetContext(
      int participantRows,
      int operatorRows,
      List<Column> columns,
      List<List<String>> samples,
      List<String> tabs) {
    this.participantRows = participantRows;
    this.operatorRows = operatorRows;
    this.columns = columns;
    this.samples = samples;
    this.tabs = tabs;
  }

  /** The free tabs' names (#855): operator-chosen labels, so a new tab gets a name of its own. */
  List<String> tabs() {
    return tabs;
  }

  List<Column> columns() {
    return columns;
  }

  List<List<String>> samples() {
    return samples;
  }

  /** Reads {@code body.sheet}, applying the rules above. A malformed shape is 400 {@code sheet}. */
  static SheetContext read(JsonNode sheet) {
    if (sheet == null || !sheet.isObject()) throw invalid();
    int participants = count(sheet.get("participantRows"));
    int operators = count(sheet.get("operatorRows"));
    JsonNode list = sheet.get("columns");
    if (list == null || !list.isArray() || list.isEmpty() || list.size() > COLUMNS_MAX) {
      throw invalid();
    }
    List<Column> columns = new ArrayList<>();
    Set<String> letters = new HashSet<>();
    for (JsonNode item : list) {
      Column column = column(item);
      if (!letters.add(column.letter())) throw invalid();
      columns.add(column);
    }
    List<List<String>> samples = new ArrayList<>();
    JsonNode rows = sheet.get("samples");
    if (rows != null && !rows.isNull()) {
      if (!rows.isArray()) throw invalid();
      int index = 0;
      for (JsonNode row : rows) {
        if (index >= SAMPLES_MAX) break;
        if (!row.isArray()) throw invalid();
        index++;
        List<String> cells = new ArrayList<>();
        for (int c = 0; c < columns.size(); c++) {
          cells.add(sampleCell(columns.get(c), row.get(c), index));
        }
        samples.add(cells);
      }
    }
    List<String> tabs = new ArrayList<>();
    JsonNode names = sheet.get("tabs");
    if (names != null && !names.isNull()) {
      if (!names.isArray() || names.size() > TABS_MAX) throw invalid();
      for (JsonNode name : names) {
        String text = text(name);
        if (text == null || text.isBlank() || text.length() > TAB_NAME_MAX) throw invalid();
        tabs.add(text.strip());
      }
    }
    return new SheetContext(participants, operators, columns, samples, List.copyOf(tabs));
  }

  private static Column column(JsonNode item) {
    if (item == null || !item.isObject()) throw invalid();
    String letter = text(item.get("letter"));
    if (letter == null || !letter.matches("[A-Z]{1,3}")) throw invalid();
    String label = text(item.get("label"));
    if (label == null || label.isBlank()) throw invalid();
    label = label.strip();
    if (label.length() > LABEL_MAX) label = label.substring(0, LABEL_MAX);
    String type = text(item.get("type"));
    if (type == null || !TYPES.contains(type)) throw invalid();
    int blank = count(item.get("blank"));
    int distinct = count(item.get("distinct"));
    List<Value> values = values(item.get("values"));
    boolean keep =
        values != null
            && !PRIVATE_TYPES.contains(type)
            && !privateLabel(label)
            && distinct <= VALUES_MAX
            && values.size() <= VALUES_MAX
            && !("sheet".equals(type)
                && (distinct > SHEET_DISTINCT_MAX || values.size() > SHEET_DISTINCT_MAX))
            && values.stream().allMatch(v -> v.value().length() <= VALUE_LENGTH_MAX);
    List<String> options = options(item.get("options"));
    boolean keepOptions =
        options != null
            && !options.isEmpty()
            && !PRIVATE_TYPES.contains(type)
            && !"sheet".equals(type)
            && !privateLabel(label);
    return new Column(
        letter,
        label,
        type,
        keep ? List.copyOf(values) : null,
        blank,
        distinct,
        keepOptions ? options : null);
  }

  /** The fixed values; too many or too long ones are left out as a whole. */
  private static List<String> options(JsonNode node) {
    if (node == null || node.isNull()) return null;
    if (!node.isArray()) throw invalid();
    if (node.size() > VALUES_MAX) return null;
    List<String> out = new ArrayList<>();
    for (JsonNode item : node) {
      String value = text(item);
      if (value == null) throw invalid();
      if (value.isBlank() || value.length() > VALUE_LENGTH_MAX) return null;
      if (OTHER_TEXT.matcher(value).matches()) value = OTHER;
      if (!out.contains(value)) out.add(value);
    }
    return List.copyOf(out);
  }

  private static List<Value> values(JsonNode node) {
    if (node == null || node.isNull()) return null;
    if (!node.isArray()) throw invalid();
    List<Value> out = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isObject()) throw invalid();
      String value = text(item.get("value"));
      if (value == null) throw invalid();
      // "기타: …" is what a participant typed for 기타: only "기타" goes out.
      if (OTHER_TEXT.matcher(value).matches()) value = OTHER;
      int count = count(item.get("count"));
      String key = value;
      int at = -1;
      for (int i = 0; i < out.size(); i++) if (out.get(i).value().equals(key)) at = i;
      if (at >= 0) out.set(at, new Value(key, out.get(at).count() + count));
      else out.add(new Value(value, count));
      if (out.size() > VALUES_MAX) return out; // too many: dropped by the caller
    }
    return out;
  }

  private static String sampleCell(Column column, JsonNode cell, int row) {
    if ("person".equals(column.type())) return "참가자" + row;
    String value = cell == null || cell.isNull() ? "" : cell.isString() ? cell.asString() : null;
    if (value == null) throw invalid();
    if (value.isEmpty()) return "";
    if (!column.valuesKept()) return HIDDEN;
    // A multiple-choice cell is "a, b": each part must be a kept value.
    List<String> parts =
        "multi".equals(column.type()) ? List.of(value.split(",\\s*")) : List.of(value);
    for (String part : parts) {
      if (column.values().stream().noneMatch(v -> v.value().equals(part))) return HIDDEN;
    }
    return value;
  }

  static boolean privateLabel(String label) {
    String normalized = normalize(label);
    return PRIVATE_LABELS.stream().anyMatch(word -> normalized.contains(normalize(word)));
  }

  private static String normalize(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFC)
        .toLowerCase(Locale.ROOT)
        .replaceAll("[\\s\\p{P}\\p{S}]", "");
  }

  /** The text the model reads. */
  String describe() {
    StringBuilder out = new StringBuilder();
    int firstOperator = participantRows + 1;
    out.append("행: 머리행 없음. 1~").append(participantRows).append("행은 참가자 한 명씩");
    if (operatorRows > 0) {
      out.append(", ")
          .append(firstOperator)
          .append("~")
          .append(participantRows + operatorRows)
          .append("행은 운영자가 만든 행");
    }
    out.append(". 새로 넣는 표는 ").append(participantRows + operatorRows + 1).append("행부터 들어간다.\n열:\n");
    for (Column column : columns) {
      out.append(column.letter())
          .append(" ")
          .append(column.label())
          .append(" [")
          .append(column.type())
          .append("] ");
      if (column.valuesKept()) {
        out.append("값: ");
        List<String> parts = new ArrayList<>();
        for (Value value : column.values()) parts.add("\"" + value.value() + "\" " + value.count());
        out.append(String.join(", ", parts));
      } else {
        out.append("값 비공개, 서로 다른 값 ").append(column.distinct()).append("개");
      }
      out.append(" / 빈칸 ").append(column.blank());
      if (column.options() != null) {
        out.append(" / 고를 수 있는 값: ").append(String.join(", ", column.options()));
      }
      out.append("\n");
    }
    out.append("탭: 이 시트는 다른 탭의 수식에서 \"참가자\"로 부른다. 다른 탭: ")
        .append(tabs.isEmpty() ? "없음" : String.join(", ", tabs))
        .append("\n");
    if (!samples.isEmpty()) {
      out.append("샘플(가명, 실제 행 아님):\n");
      for (List<String> row : samples) {
        List<String> cells = new ArrayList<>();
        for (int c = 0; c < columns.size(); c++) {
          cells.add(columns.get(c).letter() + "=" + row.get(c));
        }
        out.append(String.join(" | ", cells)).append("\n");
      }
    }
    return out.toString();
  }

  private static int count(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || node.asInt() < 0 || node.asInt() > ROWS_MAX) {
      throw invalid();
    }
    return node.asInt();
  }

  private static String text(JsonNode node) {
    return node != null && node.isString() ? node.asString() : null;
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "sheet"));
  }
}
