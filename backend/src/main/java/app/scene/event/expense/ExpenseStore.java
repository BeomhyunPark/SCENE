package app.scene.event.expense;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.expense.mapper.ExpenseMapper;
import app.scene.event.lifecycle.EventRepository;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The writes of a new receipt (DEC-159), each in its own transaction so the model call between them
 * holds no lock or connection.
 */
@Component
class ExpenseStore {

  private final EventRepository events;
  private final ExpenseMapper expenses;
  private final AuditLogRepository auditLogs;

  ExpenseStore(EventRepository events, ExpenseMapper expenses, AuditLogRepository auditLogs) {
    this.events = events;
    this.expenses = expenses;
    this.auditLogs = auditLogs;
  }

  /** The new row, or the one an earlier try with the same {@code clientId} left. */
  @Transactional
  ExpenseRow insert(
      UUID spaceId, UUID eventId, UUID actorId, ExpenseService.NewExpense e, Instant at) {
    lockWritable(spaceId, eventId);
    ExpenseRow existing = expenses.findByClientId(spaceId, eventId, e.clientId());
    if (existing != null) {
      return existing;
    }
    if (expenses.count(spaceId, eventId) >= ExpenseService.ITEMS_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, java.util.Map.of("field", "items"));
    }
    UUID id = UUID.randomUUID();
    expenses.insert(
        spaceId,
        eventId,
        id,
        e.clientId(),
        e.spentOn(),
        e.store(),
        e.amount(),
        e.category(),
        e.payer(),
        e.memo(),
        e.needsCheck(),
        actorId,
        at);
    if (e.photo() != null) {
      expenses.insertPhoto(spaceId, eventId, id, e.photo().mediaType(), e.photo().data(), at);
    }
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EXPENSE_ADDED,
        "{\"expenseId\":\"" + id + "\",\"photo\":" + (e.photo() != null) + "}",
        at);
    return expenses.find(spaceId, eventId, id);
  }

  void lockWritable(UUID spaceId, UUID eventId) {
    if ("ARCHIVED".equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
  }
}
