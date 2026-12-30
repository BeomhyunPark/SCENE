package app.scene.event.rostersheet.chat;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.aicontext.HiddenNames;
import app.scene.event.aicontext.HiddenNamesReader;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.rostersheet.RosterSheetService;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 시트 AI 채팅 (#856): the operator asks in words, the model proposes a formula (or a small table, or a
 * new column) and the screen shows it with values it computes on the real data. Nothing is saved
 * here: only the operator's "시트에 넣기" writes, through the sheet's own operations. Only the ask and
 * the sheet's shape as {@link SheetContext} keeps it go out, both without the names of participants
 * and operators or their contacts ({@link HiddenNames}); the reply gets them back. Logs carry the
 * event, the outcome, tokens and time, never the ask or the sheet.
 */
@Service
public class SheetChat {

  static final String FEATURE = "SHEET_CHAT";
  static final int MESSAGE_MAX = 500;
  static final int RETRY_MAX = 2000;
  static final int CELL_ROWS_MAX = 60;
  static final int CELL_COLS_MAX = 10;
  static final int CELL_MAX = 1000;
  static final int LABEL_MAX = 100;
  static final int SUMMARY_MAX = 300;
  static final int TAB_NAME_MAX = 50;
  static final int TAB_ROWS_MAX = 100;
  static final int TAB_COLS_MAX = 26;
  static final int ANSWER_MAX = 600;
  static final int HISTORY_MAX = 20;
  static final int MADE_TABS_MAX = 5;
  static final int FORMATS_MAX = 60;
  static final int RULES_MAX = 20;

  /** The sheet's own palettes (SheetGrid COLORS and FILLS): keep the three lists together. */
  static final java.util.Set<String> TEXT_COLORS =
      java.util.Set.of(
          "#000000", "#5f6368", "#b00020", "#d93025", "#e37400", "#f9ab00", "#188038", "#1a73e8",
          "#9334e6", "#ffffff");

  static final java.util.Set<String> FILL_COLORS =
      java.util.Set.of(
          "#fce8e6", "#fef7e0", "#e6f4ea", "#e8f0fe", "#f3e8fd", "#fde7f3", "#f1f3f4", "#fad2cf",
          "#ceead6", "#d2e3fc");

  static final java.util.Set<String> RULE_OPS =
      java.util.Set.of(
          "empty", "notEmpty", "eq", "neq", "contains", "notContains", "gt", "gte", "lt", "lte");

  static final java.util.Set<String> KINDS =
      java.util.Set.of("CELLS", "COLUMN", "TAB", "EDIT_TAB", "ANSWER", "NONE");

  private static final java.util.regex.Pattern RANGE =
      java.util.regex.Pattern.compile("([A-Z])([0-9]{1,3})(?::([A-Z])([0-9]{1,3}))?");

  private static final java.util.regex.Pattern TAB_NAME_FORBIDDEN =
      java.util.regex.Pattern.compile("[!'\\[\\]\\p{Cntrl}]");

  private static final Logger log = LoggerFactory.getLogger(SheetChat.class);

  /** What the screen gets: the model's proposal, checked for shape (the screen parses formulas). */
  public record Result(
      String kind,
      String summary,
      String columnLabel,
      String formula,
      String tabName,
      String newTabName,
      List<List<String>> cells,
      List<SheetChatModel.Format> formats,
      List<SheetChatModel.Rule> rules) {}

  private final AiProperties properties;
  private final SheetChatModel model;
  private final RosterSheetService sheets;
  private final AiDailyCalls daily;
  private final HiddenNamesReader hidden;

  SheetChat(
      AiProperties properties,
      SheetChatModel model,
      RosterSheetService sheets,
      AiDailyCalls daily,
      HiddenNamesReader hidden) {
    this.properties = properties;
    this.model = model;
    this.sheets = sheets;
    this.daily = daily;
    this.hidden = hidden;
  }

  /** Whether the key is set. Off: the screen shows no button and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → 404/403/409 as a sheet change → 400 → 429 daily limit → 502 model → proposal. */
  public Result ask(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = sheets.openForWrite(actorId, eventId);
    if (body == null || !body.isObject()) throw invalid("message");
    String message = text(body, "message");
    if (message == null || message.isBlank() || message.length() > MESSAGE_MAX) {
      throw invalid("message");
    }
    String retry = text(body, "retry");
    if (retry != null && retry.length() > RETRY_MAX) throw invalid("retry");
    SheetContext context = SheetContext.read(body.get("sheet"));
    List<SheetChatModel.Turn> history = history(body.get("history"));
    List<SheetChatModel.MadeTab> made = madeTabs(body.get("tabs"));
    daily.take(FEATURE, spaceId, eventId);

    HiddenNames names = hidden.read(spaceId, eventId);
    SheetChatModel.Request request =
        new SheetChatModel.Request(
            names.mask(message.strip(), context.tabs()),
            names.plain(context.describe()),
            retry == null ? null : names.plain(retry),
            history.stream().map(turn -> masked(names, turn, context.tabs())).toList(),
            made.stream().map(tab -> masked(names, tab)).toList());
    long started = System.nanoTime();
    try {
      SheetChatModel.Reply reply = model.propose(request);
      // Charged as soon as it answers, also when the answer is then refused (#857).
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      Result result =
          checked(unmasked(names, reply.proposal()), context.columns().size(), context.tabs());
      log.info(
          "sheet chat ok event={} model={} kind={} retry={} turns={} inputTokens={} outputTokens={}"
              + " ms={}",
          eventId,
          properties.model(FEATURE),
          result.kind(),
          retry != null,
          history.size(),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (SheetChatModel.Failure e) {
      log.warn(
          "sheet chat failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  private static SheetChatModel.Turn masked(
      HiddenNames names, SheetChatModel.Turn turn, List<String> tabs) {
    return new SheetChatModel.Turn(
        names.mask(turn.ask(), tabs),
        turn.kind(),
        names.plain(turn.summary()),
        names.plain(turn.tabName()),
        turn.applied());
  }

  private static SheetChatModel.MadeTab masked(HiddenNames names, SheetChatModel.MadeTab tab) {
    return new SheetChatModel.MadeTab(
        names.plain(tab.name()),
        tab.cells().stream().map(row -> row.stream().map(names::plain).toList()).toList());
  }

  /** The names back where the model wrote their tokens, such as a formula that looks one up. */
  private static SheetChatModel.Proposal unmasked(HiddenNames names, SheetChatModel.Proposal made) {
    if (made == null) return null;
    UnaryOperator<String> back = text -> text == null ? null : names.unmask(text);
    return new SheetChatModel.Proposal(
        made.kind(),
        back.apply(made.summary()),
        back.apply(made.columnLabel()),
        back.apply(made.formula()),
        back.apply(made.tabName()),
        back.apply(made.newTabName()),
        made.cells() == null
            ? null
            : made.cells().stream()
                .map(row -> row == null ? null : row.stream().map(back).toList())
                .toList(),
        made.formats(),
        made.rules() == null
            ? null
            : made.rules().stream()
                .map(
                    rule ->
                        rule == null
                            ? null
                            : new SheetChatModel.Rule(
                                rule.column(),
                                rule.op(),
                                back.apply(rule.value()),
                                rule.fill(),
                                rule.color(),
                                rule.bold()))
                .toList());
  }

  /** The shape the screen can place; anything else is a failed call. */
  static Result checked(SheetChatModel.Proposal proposal, int columnCount)
      throws SheetChatModel.Failure {
    return checked(proposal, columnCount, List.of());
  }

  /** {@code tabs}: the free tabs' names, the only ones an EDIT_TAB may name. */
  static Result checked(SheetChatModel.Proposal proposal, int columnCount, List<String> tabs)
      throws SheetChatModel.Failure {
    if (proposal == null || proposal.kind() == null) throw new SheetChatModel.Failure("no kind");
    String kind = proposal.kind().strip().toUpperCase(Locale.ROOT);
    String summary = clip(proposal.summary(), SUMMARY_MAX);
    switch (kind) {
      case "NONE" -> {
        return new Result("NONE", summary, null, null, null, null, List.of(), List.of(), List.of());
      }
      case "ANSWER" -> {
        String answer = clip(proposal.summary(), ANSWER_MAX);
        if (answer.isEmpty()) throw new SheetChatModel.Failure("no answer");
        return new Result(
            "ANSWER", answer, null, null, null, null, List.of(), List.of(), List.of());
      }
      case "COLUMN" -> {
        String label = clip(proposal.columnLabel(), LABEL_MAX);
        String formula = proposal.formula() == null ? "" : proposal.formula().strip();
        if (label.isEmpty()) throw new SheetChatModel.Failure("no label");
        if (!formula.startsWith("=") || formula.length() > CELL_MAX) {
          throw new SheetChatModel.Failure("bad formula");
        }
        return new Result(
            "COLUMN", summary, label, formula, null, null, List.of(), List.of(), List.of());
      }
      case "CELLS", "TAB", "EDIT_TAB" -> {
        boolean tab = !"CELLS".equals(kind);
        boolean edit = "EDIT_TAB".equals(kind);
        String tabName = tab ? clip(proposal.tabName(), TAB_NAME_MAX) : null;
        if (tab && (tabName.isEmpty() || TAB_NAME_FORBIDDEN.matcher(tabName).find())) {
          throw new SheetChatModel.Failure("tab name");
        }
        if (edit && tabs.stream().noneMatch(name -> name.equalsIgnoreCase(tabName))) {
          throw new SheetChatModel.Failure("no such tab");
        }
        String newTabName = edit ? clip(proposal.newTabName(), TAB_NAME_MAX) : null;
        if (edit && TAB_NAME_FORBIDDEN.matcher(newTabName).find()) {
          throw new SheetChatModel.Failure("tab name");
        }
        List<List<String>> rows = rows(proposal.cells());
        List<SheetChatModel.Format> formats = tab ? formats(proposal.formats()) : List.of();
        List<SheetChatModel.Rule> rules = tab ? rules(proposal.rules()) : List.of();
        boolean restyle = edit && (!formats.isEmpty() || !rules.isEmpty() || !newTabName.isEmpty());
        if (rows.isEmpty() && !restyle) throw new SheetChatModel.Failure("no cells");
        int widest = rows.stream().mapToInt(List::size).max().orElse(0);
        int rowsMax = tab ? TAB_ROWS_MAX : CELL_ROWS_MAX;
        int colsMax = tab ? TAB_COLS_MAX : Math.min(CELL_COLS_MAX, columnCount);
        if (rows.size() > rowsMax || widest > colsMax) {
          throw new SheetChatModel.Failure("too large");
        }
        return new Result(kind, summary, null, null, tabName, newTabName, rows, formats, rules);
      }
      default -> throw new SheetChatModel.Failure("kind");
    }
  }

  private static List<List<String>> rows(List<List<String>> proposed)
      throws SheetChatModel.Failure {
    List<List<String>> rows = new ArrayList<>();
    for (List<String> row : proposed == null ? List.<List<String>>of() : proposed) {
      List<String> cells = new ArrayList<>();
      for (String cell : row == null ? List.<String>of() : row) {
        String value = cell == null ? "" : cell.strip();
        if (value.length() > CELL_MAX) throw new SheetChatModel.Failure("cell too long");
        cells.add(value);
      }
      while (!cells.isEmpty() && cells.getLast().isEmpty()) cells.removeLast();
      rows.add(cells);
    }
    while (!rows.isEmpty() && rows.getLast().isEmpty()) rows.removeLast();
    return List.copyOf(rows.stream().map(List::copyOf).toList());
  }

  /**
   * Formats inside the tab's 26 × 100 cells, in the sheet's palettes. One that does not fit is left
   * out: the content still goes on, the operator sees the preview before "적용".
   */
  static List<SheetChatModel.Format> formats(List<SheetChatModel.Format> proposed) {
    List<SheetChatModel.Format> out = new ArrayList<>();
    for (SheetChatModel.Format format :
        proposed == null ? List.<SheetChatModel.Format>of() : proposed) {
      if (format == null || format.range() == null || out.size() >= FORMATS_MAX) continue;
      String range = format.range().strip().toUpperCase(Locale.ROOT);
      java.util.regex.Matcher match = RANGE.matcher(range);
      if (!match.matches()) continue;
      int r1 = Integer.parseInt(match.group(2));
      int r2 = match.group(4) == null ? r1 : Integer.parseInt(match.group(4));
      if (r1 < 1 || r2 < 1 || r1 > TAB_ROWS_MAX || r2 > TAB_ROWS_MAX) continue;
      String fill = color(format.fill(), FILL_COLORS);
      String color = color(format.color(), TEXT_COLORS);
      String align = format.align() == null ? "" : format.align().strip().toLowerCase(Locale.ROOT);
      if (!List.of("", "left", "center", "right").contains(align)) align = "";
      if (!format.bold() && fill.isEmpty() && color.isEmpty() && align.isEmpty()) continue;
      out.add(new SheetChatModel.Format(range, format.bold(), fill, color, align));
    }
    return List.copyOf(out);
  }

  static List<SheetChatModel.Rule> rules(List<SheetChatModel.Rule> proposed) {
    List<SheetChatModel.Rule> out = new ArrayList<>();
    for (SheetChatModel.Rule rule : proposed == null ? List.<SheetChatModel.Rule>of() : proposed) {
      if (rule == null || rule.column() == null || out.size() >= RULES_MAX) continue;
      String column = rule.column().strip().toUpperCase(Locale.ROOT);
      if (!column.matches("[A-Z]")) continue;
      String op = rule.op() == null ? "" : rule.op().strip();
      if (!RULE_OPS.contains(op)) continue;
      String value = rule.value() == null ? "" : rule.value().strip();
      if (value.length() > 200) continue;
      String fill = color(rule.fill(), FILL_COLORS);
      String color = color(rule.color(), TEXT_COLORS);
      if (!rule.bold() && fill.isEmpty() && color.isEmpty()) continue;
      out.add(new SheetChatModel.Rule(column, op, value, fill, color, rule.bold()));
    }
    return List.copyOf(out);
  }

  private static String color(String value, java.util.Set<String> palette) {
    if (value == null) return "";
    String lower = value.strip().toLowerCase(Locale.ROOT);
    return palette.contains(lower) ? lower : "";
  }

  /**
   * The panel's earlier turns (#869), newest last; at most {@value #HISTORY_MAX}, the oldest
   * dropped. Each is the operator's ask and what came back; a malformed one is 400 {@code history}.
   */
  static List<SheetChatModel.Turn> history(JsonNode node) {
    if (node == null || node.isNull()) return List.of();
    if (!node.isArray()) throw invalid("history");
    List<SheetChatModel.Turn> out = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isObject()) throw invalid("history");
      String ask = text(item, "ask", "history");
      String kind = text(item, "kind", "history");
      String summary = text(item, "summary", "history");
      String tabName = text(item, "tabName", "history");
      if (ask == null || ask.isBlank() || ask.length() > MESSAGE_MAX) throw invalid("history");
      if (kind == null || !KINDS.contains(kind)) throw invalid("history");
      if (summary != null && summary.length() > ANSWER_MAX) throw invalid("history");
      if (tabName != null && tabName.length() > TAB_NAME_MAX) throw invalid("history");
      JsonNode applied = item.get("applied");
      out.add(
          new SheetChatModel.Turn(
              ask.strip(),
              kind,
              summary == null ? "" : summary.strip(),
              tabName == null ? "" : tabName.strip(),
              applied != null && applied.isBoolean() && applied.asBoolean()));
    }
    return out.size() > HISTORY_MAX
        ? List.copyOf(out.subList(out.size() - HISTORY_MAX, out.size()))
        : List.copyOf(out);
  }

  /**
   * The tabs this conversation made or changed, with the cells the model wrote there (#869): what
   * the model itself proposed, not what the sheet holds. Sized as a TAB proposal.
   */
  static List<SheetChatModel.MadeTab> madeTabs(JsonNode node) {
    if (node == null || node.isNull()) return List.of();
    if (!node.isArray() || node.size() > MADE_TABS_MAX) throw invalid("tabs");
    List<SheetChatModel.MadeTab> out = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isObject()) throw invalid("tabs");
      String name = text(item, "name", "tabs");
      if (name == null || name.isBlank() || name.length() > TAB_NAME_MAX) throw invalid("tabs");
      JsonNode cells = item.get("cells");
      if (cells == null || !cells.isArray() || cells.size() > TAB_ROWS_MAX) throw invalid("tabs");
      List<List<String>> rows = new ArrayList<>();
      for (JsonNode row : cells) {
        if (!row.isArray() || row.size() > TAB_COLS_MAX) throw invalid("tabs");
        List<String> line = new ArrayList<>();
        for (JsonNode cell : row) {
          if (!cell.isString() || cell.asString().length() > CELL_MAX) throw invalid("tabs");
          line.add(cell.asString());
        }
        rows.add(List.copyOf(line));
      }
      out.add(new SheetChatModel.MadeTab(name.strip(), List.copyOf(rows)));
    }
    return List.copyOf(out);
  }

  private static String clip(String value, int max) {
    if (value == null) return "";
    String out = value.strip();
    return out.length() > max ? out.substring(0, max) : out;
  }

  private static String text(JsonNode body, String field) {
    return text(body, field, field);
  }

  private static String text(JsonNode body, String field, String reported) {
    JsonNode value = body.get(field);
    if (value == null || value.isNull()) return null;
    if (!value.isString()) throw invalid(reported);
    return value.asString();
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
