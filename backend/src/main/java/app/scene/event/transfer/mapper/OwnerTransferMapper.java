package app.scene.event.transfer.mapper;

import app.scene.event.transfer.DueTransfer;
import app.scene.event.transfer.TransferRow;
import app.scene.event.transfer.TransferView;
import app.scene.event.transfer.param.TransferAcceptUpdate;
import app.scene.event.transfer.param.TransferCompletion;
import app.scene.event.transfer.param.TransferDueQuery;
import app.scene.event.transfer.param.TransferEventQuery;
import app.scene.event.transfer.param.TransferId;
import app.scene.event.transfer.param.TransferInsert;
import app.scene.event.transfer.param.TransferLockKey;
import app.scene.event.transfer.param.TransferSnapshotRestore;
import app.scene.event.transfer.param.TransferStatusUpdate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface OwnerTransferMapper {

  TransferRow findEventById(TransferId key);

  TransferRow findForUpdate(TransferLockKey key);

  List<DueTransfer> findDueForUpdate(TransferDueQuery query);

  TransferView findView(TransferLockKey key);

  UUID lockEvent(TransferEventQuery query);

  int countHandover(TransferEventQuery query);

  int insertPending(TransferInsert insert);

  int updateAccepted(TransferAcceptUpdate update);

  int updateCompleted(TransferCompletion update);

  int updateStatus(TransferStatusUpdate update);

  int restoreOverrides(TransferSnapshotRestore restore);
}
