package app.scene.event.expense.mapper;

import app.scene.event.expense.ExpensePhoto;
import app.scene.event.expense.ExpenseRow;
import app.scene.event.expense.ExpenseSettingsRow;
import app.scene.event.expense.FeeIncome;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ExpenseMapper {

  ExpenseSettingsRow findSettings(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int upsertSettings(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("budget") Integer budget,
      @Param("incomes") String incomes,
      @Param("version") int version,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  List<ExpenseRow> findAll(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  ExpenseRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  ExpenseRow findByClientId(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("clientId") UUID clientId);

  int count(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("clientId") UUID clientId,
      @Param("spentOn") LocalDate spentOn,
      @Param("store") String store,
      @Param("amount") Integer amount,
      @Param("category") String category,
      @Param("payer") String payer,
      @Param("memo") String memo,
      @Param("needsCheck") boolean needsCheck,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int insertPhoto(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("expenseId") UUID expenseId,
      @Param("mediaType") String mediaType,
      @Param("data") byte[] data,
      @Param("at") Instant at);

  int fillRead(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("spentOn") LocalDate spentOn,
      @Param("store") String store,
      @Param("amount") Integer amount,
      @Param("category") String category,
      @Param("needsCheck") boolean needsCheck);

  int update(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("spentOn") LocalDate spentOn,
      @Param("store") String store,
      @Param("amount") Integer amount,
      @Param("category") String category,
      @Param("payer") String payer,
      @Param("repaid") boolean repaid,
      @Param("memo") String memo,
      @Param("version") int version,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int deletePhoto(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  int delete(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  ExpensePhoto findPhoto(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  FeeIncome feeIncome(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);
}
