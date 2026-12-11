package app.scene.event.transfer;

import app.scene.event.transfer.mapper.OwnerTransferMapper;
import app.scene.event.transfer.param.TransferAcceptUpdate;
import app.scene.event.transfer.param.TransferCompletion;
import app.scene.event.transfer.param.TransferDueQuery;
import app.scene.event.transfer.param.TransferEventQuery;
import app.scene.event.transfer.param.TransferId;
import app.scene.event.transfer.param.TransferInsert;
import app.scene.event.transfer.param.TransferLockKey;
import app.scene.event.transfer.param.TransferSnapshotRestore;
import app.scene.event.transfer.param.TransferStatusUpdate;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class OwnerTransferRepository {

  private static final String HANDOVER = "HANDOVER";
  private static final String PENDING = "PENDING";
  private static final String COMPLETED = "COMPLETED";

  private final OwnerTransferMapper transfers;

  public OwnerTransferRepository(OwnerTransferMapper transfers) {
    this.transfers = transfers;
  }

  public Optional<TransferRow> findEvent(UUID transferId) {
    return Optional.ofNullable(transfers.findEventById(TransferId.of(transferId)));
  }

  public Optional<TransferRow> findForUpdate(UUID spaceId, UUID transferId) {
    return Optional.ofNullable(transfers.findForUpdate(TransferLockKey.of(spaceId, transferId)));
  }

  public List<DueTransfer> findDueForUpdate(Instant now) {
    return transfers.findDueForUpdate(TransferDueQuery.of(now, HANDOVER));
  }

  public Optional<TransferView> findView(UUID spaceId, UUID transferId) {
    return Optional.ofNullable(transfers.findView(TransferLockKey.of(spaceId, transferId)));
  }

  /** Locks the event row so request and accept on one event run one at a time. */
  public void lockEvent(UUID spaceId, UUID eventId) {
    transfers.lockEvent(TransferEventQuery.of(spaceId, eventId, HANDOVER, false));
  }

  /** Any stored {@code HANDOVER}, including one past its end that is not completed yet. */
  public boolean hasHandover(UUID spaceId, UUID eventId) {
    return transfers.countHandover(TransferEventQuery.of(spaceId, eventId, HANDOVER, false)) > 0;
  }

  /** A {@code HANDOVER} whose end is still ahead of the database clock. */
  public boolean hasRunningHandover(UUID spaceId, UUID eventId) {
    return transfers.countHandover(TransferEventQuery.of(spaceId, eventId, HANDOVER, true)) > 0;
  }

  @Transactional
  public int insertPending(
      UUID transferId, UUID spaceId, UUID eventId, UUID fromUserId, UUID toUserId) {
    return transfers.insertPending(
        TransferInsert.of(transferId, spaceId, eventId, fromUserId, toUserId));
  }

  @Transactional
  public int updateCompleted(UUID spaceId, UUID transferId) {
    return transfers.updateCompleted(
        TransferCompletion.of(spaceId, transferId, COMPLETED, HANDOVER));
  }

  @Transactional
  public int updateAccepted(
      UUID spaceId,
      UUID transferId,
      String priorRole,
      Instant acceptedAt,
      Instant endsAt,
      String snapshot) {
    return transfers.updateAccepted(
        TransferAcceptUpdate.of(
            spaceId, transferId, priorRole, acceptedAt, endsAt, snapshot, HANDOVER, PENDING));
  }

  @Transactional
  public int updateStatus(UUID spaceId, UUID transferId, String status, String expectedStatus) {
    return transfers.updateStatus(
        TransferStatusUpdate.of(spaceId, transferId, status, expectedStatus));
  }

  @Transactional
  public int restoreOverrides(UUID spaceId, UUID eventId, UUID userId, String snapshot) {
    return transfers.restoreOverrides(
        TransferSnapshotRestore.of(spaceId, eventId, userId, snapshot));
  }
}
