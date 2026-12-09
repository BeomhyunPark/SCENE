package app.scene.event.rostersheet.chat;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.rostersheet.RosterSheetService;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 시트 AI 채팅 (#856): the operator asks in words, the model proposes a formula (or a small table, or a
 * new column) and the screen shows it with values it computes on the real data. Nothing is saved
 * here: only the operator's "적용" writes, through the sheet's own operations. Only the ask and the
 * sheet's shape as {@link SheetContext} keeps it go out. Logs carry the event, the outcome, tokens
 * and time, never the ask or the sheet.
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

  private static final Logger log = LoggerFactory.getLogger(SheetChat.class);

  /** What the screen gets: the model's proposal, checked for shape (the screen parses formulas). */
  public record Result(
      String kind, String summary, String columnLabel, String formula, List<List<String>> cells) {}

  private final AiProperties properties;
  private final SheetChatModel model;
  private final RosterSheetService sheets;
  private final AiDailyCalls daily;

  public SheetChat(
      AiProperties properties,
      SheetChatModel model,
      RosterSheetService sheets,
      AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.sheets = sheets;
    this.daily = daily;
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
    daily.take(FEATURE, spaceId, eventId);

    SheetChatModel.Request request =
        new SheetChatModel.Request(message.strip(), context.describe(), retry);
    long started = System.nanoTime();
    try {
      SheetChatModel.Reply reply = model.propose(request);
      Result result = checked(reply.proposal(), context.columns().size());
      log.info(
          "sheet chat ok event={} model={} kind={} retry={} inputTokens={} outputTokens={} ms={}",
          eventId,
          properties.model(),
          result.kind(),
          retry != null,
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (SheetChatModel.Failure e) {
      log.warn(
          "sheet chat failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** The shape the screen can place; anything else is a failed call. */
  static Result checked(SheetChatModel.Proposal proposal, int columnCount)
      throws SheetChatModel.Failure {
    if (proposal == null || proposal.kind() == null) throw new SheetChatModel.Failure("no kind");
    String kind = proposal.kind().strip().toUpperCase(Locale.ROOT);
    String summary = clip(proposal.summary(), SUMMARY_MAX);
    switch (kind) {
      case "NONE" -> {
        return new Result("NONE", summary, null, null, List.of());
      }
      case "COLUMN" -> {
        String label = clip(proposal.columnLabel(), LABEL_MAX);
        String formula = proposal.formula() == null ? "" : proposal.formula().strip();
        if (label.isEmpty()) throw new SheetChatModel.Failure("no label");
        if (!formula.startsWith("=") || formula.length() > CELL_MAX) {
          throw new SheetChatModel.Failure("bad formula");
        }
        return new Result("COLUMN", summary, label, formula, List.of());
      }
      case "CELLS" -> {
        List<List<String>> rows = new ArrayList<>();
        int widest = 0;
        for (List<String> row :
            proposal.cells() == null ? List.<List<String>>of() : proposal.cells()) {
          List<String> cells = new ArrayList<>();
          for (String cell : row == null ? List.<String>of() : row) {
            String value = cell == null ? "" : cell.strip();
            if (value.length() > CELL_MAX) throw new SheetChatModel.Failure("cell too long");
            cells.add(value);
          }
          while (!cells.isEmpty() && cells.getLast().isEmpty()) cells.removeLast();
          widest = Math.max(widest, cells.size());
          rows.add(cells);
        }
        while (!rows.isEmpty() && rows.getLast().isEmpty()) rows.removeLast();
        if (rows.isEmpty()) throw new SheetChatModel.Failure("no cells");
        if (rows.size() > CELL_ROWS_MAX || widest > Math.min(CELL_COLS_MAX, columnCount)) {
          throw new SheetChatModel.Failure("too large");
        }
        return new Result("CELLS", summary, null, null, List.copyOf(rows));
      }
      default -> throw new SheetChatModel.Failure("kind");
    }
  }

  private static String clip(String value, int max) {
    if (value == null) return "";
    String out = value.strip();
    return out.length() > max ? out.substring(0, max) : out;
  }

  private static String text(JsonNode body, String field) {
    JsonNode value = body.get(field);
    if (value == null || value.isNull()) return null;
    if (!value.isString()) throw invalid(field);
    return value.asString();
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
