package app.scene.event.rostersheet;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * The sheet document and its operations (#508). Shape:
 *
 * <pre>
 * { "columns": [{"id", "label", "after"}], "rows": [{"id"}],
 *   "cells": {"rowKey|colKey": {"v": "text or =formula", "f": {format}}},
 *   "rules": [{"id", "col", "op", "value", "color", "fill", "b"}],
 *   "tabs": [{"id", "name", "columns", "rows", "cells", "rules"}] }
 * </pre>
 *
 * A row key is {@code p:<participantId>} (kept across revisions) or {@code r:<rowId>} for an
 * operator row. A column key is {@code c:<columnId>} for an operator column or the screen's id of
 * another column (a field id, {@code status}, …). A participant row takes a value only in an
 * operator column (its other cells are answers); an operator row takes one in any column. A format
 * goes to any cell. Operations are applied in order; a later write to the same cell wins. Formulas
 * are stored as the screen sends them and are evaluated by the screen.
 *
 * <p>Free tabs (#855) sit under the participant sheet, which is the fixed first tab 참가자 and is not
 * in {@code tabs}. A free tab has the same columns, rows, cells and rules but no participant rows:
 * every cell takes a value and a column's place is its position in {@code columns}. {@code
 * addTab}, {@code renameTab}, {@code moveTab} and {@code deleteTab} change the tabs; any other
 * operation with {@code "tab": id} applies inside that tab. {@code addTab} may take {@code
 * columns} and {@code rows} counts; their ids are {@code "1"}, {@code "2"}, …, so one request can add
 * a tab and fill it ({@code r:1|c:1} is A1).
 */
final class RosterSheetDoc {

  static final int COLUMNS_MAX = 100;
  static final int ROWS_MAX = 2_000;
  static final int CELLS_MAX = 100_000;
  static final int RULES_MAX = 100;
  static final int OPS_MAX = 5_000;
  static final int LABEL_MAX = 100;
  static final int VALUE_MAX = 5_000;
  static final int TABS_MAX = 20;
  static final int TAB_NAME_MAX = 50;
  static final int TAB_COLUMNS_DEFAULT = 26;
  static final int TAB_ROWS_DEFAULT = 100;
  /** The column of event_roster_sheets.doc holds at most 4,000,000 bytes. */
  static final int DOC_BYTES_MAX = 4_000_000;
  /** The participant sheet's tab name; formulas name it as {@code 참가자!C:C}. */
  static final String ROSTER_TAB_NAME = "참가자";

  private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,40}");
  private static final Pattern ROW_KEY =
      Pattern.compile("p:[0-9a-fA-F-]{36}|r:[A-Za-z0-9_-]{1,40}");
  private static final Pattern COL_KEY = Pattern.compile("[A-Za-z0-9_:.-]{1,80}");
  private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");
  private static final Pattern TAB_NAME_FORBIDDEN = Pattern.compile("[!'\\[\\]\\p{Cntrl}]");
  private static final Set<String> FLAGS = Set.of("b", "i", "s", "u");
  private static final Set<String> ALIGN = Set.of("left", "center", "right");
  private static final Set<String> RULE_OPS =
      Set.of("empty", "notEmpty", "eq", "neq", "contains", "notContains", "gt", "gte", "lt", "lte");

  private final ObjectNode doc;
  private final JsonMapper json;

  private RosterSheetDoc(ObjectNode doc, JsonMapper json) {
    this.doc = doc;
    this.json = json;
  }

  static RosterSheetDoc empty(JsonMapper json) {
    ObjectNode doc = json.createObjectNode();
    doc.putArray("columns");
    doc.putArray("rows");
    doc.putObject("cells");
    doc.putArray("rules");
    doc.putArray("tabs");
    return new RosterSheetDoc(doc, json);
  }

  static RosterSheetDoc parse(String text, JsonMapper json) {
    RosterSheetDoc out = empty(json);
    JsonNode stored = json.readTree(text);
    if (stored instanceof ObjectNode object) {
      for (String key : List.of("columns", "rows", "cells", "rules", "tabs")) {
        if (object.get(key) != null) {
          out.doc.set(key, object.get(key));
        }
      }
    }
    return out;
  }

  ObjectNode node() {
    return doc;
  }

  String text() {
    return json.writeValueAsString(doc);
  }

  /** Applies {@code body.ops}; returns how many were applied. */
  int apply(JsonNode body) {
    JsonNode ops = body == null || !body.isObject() ? null : body.get("ops");
    if (ops == null || !ops.isArray() || ops.isEmpty() || ops.size() > OPS_MAX) {
      throw invalid("ops");
    }
    for (JsonNode op : ops) {
      applyOne(op);
    }
    int cellCount = cells(doc).size();
    if (columns(doc).size() > COLUMNS_MAX) throw invalid("columns");
    if (rows(doc).size() > ROWS_MAX) throw invalid("rows");
    for (JsonNode tab : tabs()) {
      ObjectNode sheet = (ObjectNode) tab;
      if (columns(sheet).size() > COLUMNS_MAX) throw invalid("columns");
      if (rows(sheet).size() > ROWS_MAX) throw invalid("rows");
      cellCount += cells(sheet).size();
    }
    if (cellCount > CELLS_MAX) throw invalid("cells");
    if (text().getBytes(StandardCharsets.UTF_8).length > DOC_BYTES_MAX) throw invalid("doc");
    return ops.size();
  }

  private void applyOne(JsonNode op) {
    if (op == null || !op.isObject()) throw invalid("ops");
    String name = text(op, "op", 40);
    switch (name) {
      case "addTab" -> addTab(op);
      case "renameTab" -> renameTab(op);
      case "moveTab" -> moveTab(op);
      case "deleteTab" -> deleteTab(op);
      default -> {
        ObjectNode sheet = sheetOf(op);
        boolean free = sheet != doc;
        switch (name) {
          case "addColumn" -> addColumn(sheet, op, free);
          case "updateColumn" -> updateColumn(sheet, op, free);
          case "deleteColumn" -> deleteColumn(sheet, op);
          case "addRow" -> addRow(sheet, op);
          case "deleteRow" -> deleteRow(sheet, op);
          case "setCell" -> setCell(sheet, op, free);
          case "setRules" -> setRules(sheet, op);
          default -> throw invalid("op");
        }
      }
    }
  }

  /** The participant sheet, or the free tab named by {@code op.tab}. */
  private ObjectNode sheetOf(JsonNode op) {
    if (!op.has("tab") || op.get("tab").isNull()) return doc;
    int at = indexOf(tabs(), tabId(op, "tab"));
    if (at < 0) throw missing();
    return (ObjectNode) tabs().get(at);
  }

  // --- tabs ---

  private void addTab(JsonNode op) {
    String id = id(op);
    if (indexOf(tabs(), id) >= 0) throw invalid("id");
    if (tabs().size() >= TABS_MAX) throw invalid("tabs");
    String name = tabName(op, null);
    int columnCount = count(op, "columns", TAB_COLUMNS_DEFAULT, COLUMNS_MAX);
    int rowCount = count(op, "rows", TAB_ROWS_DEFAULT, ROWS_MAX);
    ObjectNode tab = json.createObjectNode();
    tab.put("id", id);
    tab.put("name", name);
    ArrayNode columns = tab.putArray("columns");
    for (int i = 1; i <= columnCount; i++) {
      ObjectNode column = columns.addObject();
      column.put("id", String.valueOf(i));
      column.put("label", "");
      column.putNull("after");
    }
    ArrayNode rows = tab.putArray("rows");
    for (int i = 1; i <= rowCount; i++) rows.addObject().put("id", String.valueOf(i));
    tab.putObject("cells");
    tab.putArray("rules");
    JsonNode index = op.get("index");
    if (index == null || index.isNull()) {
      tabs().add(tab);
      return;
    }
    if (!index.isIntegralNumber() || index.asInt() < 0 || index.asInt() > tabs().size()) {
      throw invalid("index");
    }
    tabs().insert(index.asInt(), tab);
  }

  private void renameTab(JsonNode op) {
    String id = tabId(op, "id");
    int at = indexOf(tabs(), id);
    if (at < 0) throw missing();
    ((ObjectNode) tabs().get(at)).put("name", tabName(op, id));
  }

  private void moveTab(JsonNode op) {
    int at = indexOf(tabs(), tabId(op, "id"));
    if (at < 0) throw missing();
    JsonNode index = op.get("index");
    if (index == null || !index.isIntegralNumber()) throw invalid("index");
    int to = index.asInt();
    if (to < 0 || to >= tabs().size()) throw invalid("index");
    JsonNode tab = tabs().remove(at);
    tabs().insert(to, tab);
  }

  private void deleteTab(JsonNode op) {
    int at = indexOf(tabs(), tabId(op, "id"));
    if (at < 0) throw missing();
    tabs().remove(at);
  }

  /** A tab name formulas can quote: no ! ' [ ] or control characters, unique, not 참가자. */
  private String tabName(JsonNode op, String self) {
    JsonNode node = op.get("name");
    if (node == null || !node.isString()) throw invalid("name");
    String name = node.asString().strip();
    if (name.isEmpty()
        || name.codePointCount(0, name.length()) > TAB_NAME_MAX
        || TAB_NAME_FORBIDDEN.matcher(name).find()
        || name.equalsIgnoreCase(ROSTER_TAB_NAME)) {
      throw invalid("name");
    }
    for (JsonNode tab : tabs()) {
      if (tab.path("id").asString("").equals(self)) continue;
      if (tab.path("name").asString("").equalsIgnoreCase(name)) throw invalid("name");
    }
    return name;
  }

  private static String tabId(JsonNode op, String key) {
    String id = text(op, key, 40);
    if (!ID.matcher(id).matches()) throw invalid(key);
    return id;
  }

  private static int count(JsonNode op, String key, int fallback, int max) {
    JsonNode node = op.get(key);
    if (node == null || node.isNull()) return fallback;
    if (!node.isIntegralNumber() || node.asInt() < 1 || node.asInt() > max) throw invalid(key);
    return node.asInt();
  }

  // --- columns, rows, cells, rules of one sheet ---

  private void addColumn(ObjectNode sheet, JsonNode op, boolean free) {
    String id = id(op);
    if (indexOf(columns(sheet), id) >= 0) throw invalid("id");
    ObjectNode column = json.createObjectNode();
    column.put("id", id);
    column.put("label", free ? optionalLabel(op) : label(op));
    String after = optionalText(op, "after");
    if (after != null && !COL_KEY.matcher(after).matches()) throw invalid("after");
    if (after == null) column.putNull("after");
    else column.put("after", after);
    if (!free) {
      columns(sheet).add(column);
      return;
    }
    // A free tab's columns are in letter order: a new one goes right after `after`, or first.
    column.putNull("after");
    if (after == null) {
      columns(sheet).insert(0, column);
      return;
    }
    if (!after.startsWith("c:")) throw invalid("after");
    int at = indexOf(columns(sheet), after.substring(2));
    if (at < 0) throw missing();
    columns(sheet).insert(at + 1, column);
  }

  private void updateColumn(ObjectNode sheet, JsonNode op, boolean free) {
    int at = indexOf(columns(sheet), id(op));
    if (at < 0) throw missing();
    ObjectNode column = (ObjectNode) columns(sheet).get(at);
    if (op.has("label")) column.put("label", free ? optionalLabel(op) : label(op));
  }

  private void deleteColumn(ObjectNode sheet, JsonNode op) {
    String id = id(op);
    int at = indexOf(columns(sheet), id);
    if (at < 0) throw missing();
    columns(sheet).remove(at);
    String key = "c:" + id;
    removeCells(sheet, key, false);
    ArrayNode rules = rules(sheet);
    for (int i = rules.size() - 1; i >= 0; i--) {
      if (key.equals(rules.get(i).path("col").asString(""))) rules.remove(i);
    }
    for (JsonNode column : columns(sheet)) {
      if (key.equals(column.path("after").asString(""))) ((ObjectNode) column).putNull("after");
    }
  }

  private void addRow(ObjectNode sheet, JsonNode op) {
    String id = id(op);
    if (indexOf(rows(sheet), id) >= 0) throw invalid("id");
    ObjectNode row = json.createObjectNode();
    row.put("id", id);
    JsonNode index = op.get("index");
    if (index == null || index.isNull()) {
      rows(sheet).add(row);
      return;
    }
    if (!index.isIntegralNumber() || index.asInt() < 0 || index.asInt() > rows(sheet).size()) {
      throw invalid("index");
    }
    rows(sheet).insert(index.asInt(), row);
  }

  private void deleteRow(ObjectNode sheet, JsonNode op) {
    String id = id(op);
    int at = indexOf(rows(sheet), id);
    if (at < 0) throw missing();
    rows(sheet).remove(at);
    removeCells(sheet, "r:" + id, true);
  }

  private void setCell(ObjectNode sheet, JsonNode op, boolean free) {
    String row = text(op, "row", 80);
    String col = text(op, "col", 80);
    if (!ROW_KEY.matcher(row).matches()) throw invalid("row");
    if (!COL_KEY.matcher(col).matches()) throw invalid("col");
    if (row.startsWith("r:") && indexOf(rows(sheet), row.substring(2)) < 0) throw missing();
    boolean operatorColumn =
        col.startsWith("c:") && indexOf(columns(sheet), col.substring(2)) >= 0;
    // A free tab has its own rows and columns only.
    if (free && (!row.startsWith("r:") || !operatorColumn)) throw missing();
    String key = row + "|" + col;
    ObjectNode cell =
        cells(sheet).get(key) instanceof ObjectNode stored
            ? stored.deepCopy()
            : json.createObjectNode();
    if (op.has("value")) {
      JsonNode value = op.get("value");
      if (!operatorColumn && !row.startsWith("r:")) {
        throw invalid("col");
      }
      if (value == null || value.isNull() || (value.isString() && value.asString().isEmpty())) {
        cell.remove("v");
      } else if (value.isString() && value.asString().length() <= VALUE_MAX) {
        cell.put("v", value.asString());
      } else {
        throw invalid("value");
      }
    }
    if (op.has("format")) {
      ObjectNode format = format(op.get("format"));
      if (format == null || format.isEmpty()) cell.remove("f");
      else cell.set("f", format);
    }
    if (cell.isEmpty()) cells(sheet).remove(key);
    else cells(sheet).set(key, cell);
  }

  private void setRules(ObjectNode sheet, JsonNode op) {
    JsonNode list = op.get("rules");
    if (list == null || !list.isArray() || list.size() > RULES_MAX) throw invalid("rules");
    ArrayNode out = json.createArrayNode();
    for (JsonNode rule : list) {
      if (!rule.isObject()) throw invalid("rules");
      ObjectNode clean = json.createObjectNode();
      clean.put("id", id(rule));
      String col = text(rule, "col", 80);
      if (!COL_KEY.matcher(col).matches()) throw invalid("rules");
      clean.put("col", col);
      String ruleOp = text(rule, "op", 20);
      if (!RULE_OPS.contains(ruleOp)) throw invalid("rules");
      clean.put("op", ruleOp);
      String value = optionalText(rule, "value");
      clean.put("value", value == null ? "" : value);
      if (value != null && value.length() > 200) throw invalid("rules");
      for (String colorKey : List.of("color", "fill")) {
        String color = optionalText(rule, colorKey);
        if (color == null) continue;
        if (!COLOR.matcher(color).matches()) throw invalid("rules");
        clean.put(colorKey, color);
      }
      if (rule.path("b").asBoolean(false)) clean.put("b", true);
      out.add(clean);
    }
    sheet.set("rules", out);
  }

  private ObjectNode format(JsonNode raw) {
    if (raw == null || raw.isNull()) return null;
    if (!raw.isObject()) throw invalid("format");
    ObjectNode out = json.createObjectNode();
    for (Map.Entry<String, JsonNode> entry : raw.properties()) {
      String key = entry.getKey();
      JsonNode value = entry.getValue();
      if (value == null || value.isNull()) continue;
      if (FLAGS.contains(key) && value.isBoolean()) {
        if (value.asBoolean()) out.put(key, true);
      } else if ((key.equals("color") || key.equals("fill"))
          && value.isString()
          && COLOR.matcher(value.asString()).matches()) {
        out.put(key, value.asString());
      } else if (key.equals("align") && value.isString() && ALIGN.contains(value.asString())) {
        out.put(key, value.asString());
      } else {
        throw invalid("format");
      }
    }
    return out;
  }

  private static void removeCells(ObjectNode sheet, String key, boolean row) {
    List<String> gone = new ArrayList<>();
    for (Map.Entry<String, JsonNode> entry : cells(sheet).properties()) {
      String[] parts = entry.getKey().split("\\|", 2);
      if (parts.length == 2 && key.equals(row ? parts[0] : parts[1])) gone.add(entry.getKey());
    }
    gone.forEach(cells(sheet)::remove);
  }

  private static ArrayNode columns(ObjectNode sheet) {
    return (ArrayNode) sheet.get("columns");
  }

  private static ArrayNode rows(ObjectNode sheet) {
    return (ArrayNode) sheet.get("rows");
  }

  private static ObjectNode cells(ObjectNode sheet) {
    return (ObjectNode) sheet.get("cells");
  }

  private static ArrayNode rules(ObjectNode sheet) {
    return (ArrayNode) sheet.get("rules");
  }

  private ArrayNode tabs() {
    return (ArrayNode) doc.get("tabs");
  }

  private static int indexOf(ArrayNode list, String id) {
    for (int i = 0; i < list.size(); i++) {
      if (id.equals(list.get(i).path("id").asString(""))) return i;
    }
    return -1;
  }

  private static String id(JsonNode op) {
    String id = text(op, "id", 40);
    if (!ID.matcher(id).matches()) throw invalid("id");
    return id;
  }

  private static String label(JsonNode op) {
    JsonNode node = op.get("label");
    if (node == null || !node.isString()) throw invalid("label");
    String label = node.asString().strip();
    if (label.isEmpty() || label.codePointCount(0, label.length()) > LABEL_MAX) {
      throw invalid("label");
    }
    return label;
  }

  /** A free tab's column header is optional: its letter names it. */
  private static String optionalLabel(JsonNode op) {
    JsonNode node = op.get("label");
    if (node == null || node.isNull()) return "";
    if (!node.isString()) throw invalid("label");
    String label = node.asString().strip();
    if (label.codePointCount(0, label.length()) > LABEL_MAX) throw invalid("label");
    return label;
  }

  private static String text(JsonNode op, String key, int max) {
    JsonNode node = op.get(key);
    if (node == null || !node.isString() || node.asString().isEmpty()) throw invalid(key);
    if (node.asString().length() > max) throw invalid(key);
    return node.asString();
  }

  private static String optionalText(JsonNode op, String key) {
    JsonNode node = op.get(key);
    if (node == null || node.isNull()) return null;
    if (!node.isString()) throw invalid(key);
    return node.asString();
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static SceneException missing() {
    return new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }
}
