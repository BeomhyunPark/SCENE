package app.scene.space;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.audit.AuditActions;
import app.scene.common.web.RequestIdFilter;
import app.scene.event.transfer.OwnerTransferService;
import app.scene.space.notification.SpaceNotifications;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * DEC-063 leave HTTP, rows 14–16. Rows 1–13 and 17–19 stay out. An accepted handover is opened
 * through {@link OwnerTransferService#accept}, not through owner-transfer HTTP.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class OperatorLeaveHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired OwnerTransferService transfers;
  @Autowired SpaceNotifications notifications;
  @Autowired TransactionTemplate tx;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @Test
  void coOwnerWhoLeavesWithoutATransferKeepsTheRole() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Event Owner", "OWNER");
    UUID coOwnerId = member(spaceId, "Co Owner", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, ownerId, "OWNER");
    eventUser(spaceId, eventId, coOwnerId, "OWNER");
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-preview-14");
    assertThat(preview.propertyNames())
        .containsExactly("leaveBlocked", "blockReason", "deletesSpace", "events", "activeEvents");
    assertThat(preview.get("deletesSpace").asBoolean()).isFalse();
    assertThat(preview.get("leaveBlocked").asBoolean()).isTrue();
    assertThat(preview.get("blockReason").asString()).isEqualTo("OWNER_ROLE_HELD");
    assertThat(preview.get("events")).hasSize(1);
    JsonNode event = preview.get("events").get(0);
    assertThat(event.propertyNames())
        .containsExactly("eventId", "isOwner", "handoverAccepted", "lastOwner", "openTasks");
    assertThat(event.get("eventId").asString()).isEqualTo(eventId.toString());
    assertThat(event.get("isOwner").asBoolean()).isTrue();
    assertThat(event.get("handoverAccepted").asBoolean()).isFalse();
    assertThat(event.get("lastOwner").asBoolean()).isFalse();
    assertThat(event.get("openTasks").asInt()).isZero();
    assertThat(preview.toString())
        .doesNotContain("name")
        .doesNotContain("startsAt")
        .doesNotContain("endsAt")
        .doesNotContain("lifecycleStatus")
        .doesNotContain("displayGroup");
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");

    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[\"not-a-uuid\"]}", "req-bad-14"),
        409,
        "OWNER_ROLE_HELD",
        "req-bad-14");
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-leave-14"),
        409,
        "OWNER_ROLE_HELD",
        "req-leave-14");
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");
    assertThat(eventRole(eventId, ownerId)).isEqualTo("OWNER");
    assertThat(auditCount(spaceId)).isZero();
  }

  @Test
  void memberWhoIsAnEventsOnlyOwnerSeesWhichEventBlocks() throws Exception {
    UUID spaceId = space();
    member(spaceId, "Space Owner", "OWNER");
    UUID memberId = member(spaceId, "Event Owner", "MEMBER");
    UUID soleId = event(spaceId, "Retreat", "ACTIVE");
    UUID helpedId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, soleId, memberId, "OWNER");
    eventUser(spaceId, helpedId, memberId, "MANAGER");
    Cookie session = login(memberId);

    JsonNode preview = preview(session, spaceId, "req-preview-last");
    assertThat(preview.get("blockReason").asString()).isEqualTo("LAST_OWNER");
    for (JsonNode event : preview.get("events")) {
      boolean sole = event.get("eventId").asString().equals(soleId.toString());
      assertThat(event.get("lastOwner").asBoolean()).isEqualTo(sole);
    }
    assertThat(memberStatus(spaceId, memberId)).isEqualTo("ACTIVE");
  }

  @Test
  void pendingTransferOutranksLastOwnerAndAnOpenTask() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Last Owner", "OWNER");
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, ownerId, "OWNER");
    UUID taskId = task(spaceId, eventId, ownerId, "TODO");
    UUID transferId = pending(spaceId, eventId, ownerId, staffId);
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-preview-16");
    assertThat(preview.get("leaveBlocked").asBoolean()).isTrue();
    assertThat(preview.get("blockReason").asString()).isEqualTo("HANDOVER_NOT_ACCEPTED");
    assertThat(preview.get("events").get(0).get("openTasks").asInt()).isEqualTo(1);
    assertThat(preview.toString()).doesNotContain("LAST_OWNER").doesNotContain("RESPONSIBILITY");

    String body =
        problemBody(
            postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-leave-16"),
            409,
            "HANDOVER_NOT_ACCEPTED",
            "req-leave-16");
    assertThat(body).doesNotContain("LAST_OWNER").doesNotContain("RESPONSIBILITY");
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");
    assertThat(eventRole(eventId, ownerId)).isEqualTo("OWNER");
    assertThat(transferStatus(transferId)).isEqualTo("PENDING");
    assertThat(assignee(taskId)).isEqualTo(ownerId);
    assertThat(auditCount(spaceId)).isZero();
  }

  @Test
  void acceptedHandoverCompletesWhenTheSenderDoesNotKeepTheEvent() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Sender", "OWNER");
    UUID recipientId = member(spaceId, "Recipient", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, ownerId, "OWNER");
    eventUser(spaceId, eventId, recipientId, "MANAGER");
    UUID transferId = pending(spaceId, eventId, ownerId, recipientId);
    transfers.accept(spaceId, transferId, recipientId);
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-preview-15");
    assertThat(preview.get("leaveBlocked").asBoolean()).isFalse();
    assertThat(preview.get("blockReason").isNull()).isTrue();
    assertThat(preview.get("events").get(0).get("handoverAccepted").asBoolean()).isTrue();
    assertThat(preview.get("events").get(0).get("isOwner").asBoolean()).isTrue();

    MvcResult result =
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-leave-15")
            .andExpect(status().isOk())
            .andExpect(header().string("X-Request-Id", "req-leave-15"))
            .andReturn();
    assertThat(result.getResponse().getContentAsString()).doesNotContain("EVENT_ARCHIVED");
    assertThat(transferStatus(transferId)).isEqualTo("COMPLETED");
    assertThat(operatorCount(eventId, ownerId)).isZero();
    assertThat(eventRole(eventId, recipientId)).isEqualTo("OWNER");
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("LEFT");
    problem(
        mvc.perform(get(spacePath(spaceId)).cookie(session).header("X-Request-Id", "req-space-15")),
        403,
        "NOT_A_MEMBER",
        "req-space-15");
  }

  @Test
  void acceptedHandoverCannotBeKept() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Sender", "OWNER");
    UUID recipientId = member(spaceId, "Recipient", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, ownerId, "OWNER");
    eventUser(spaceId, eventId, recipientId, "MANAGER");
    UUID transferId = pending(spaceId, eventId, ownerId, recipientId);
    transfers.accept(spaceId, transferId, recipientId);
    Cookie session = login(ownerId);

    problem(
        postLeave(
            session, spaceId, "{\"keepEventIds\":[\"" + eventId + "\"]}", "req-keep-handover"),
        400,
        "VALIDATION_FAILED",
        "req-keep-handover");
    assertThat(transferStatus(transferId)).isEqualTo("HANDOVER");
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");
    assertThat(eventRole(eventId, ownerId)).isEqualTo("OWNER");
    assertThat(auditCount(spaceId, "EVENT_ACCESS_REVOKED")).isZero();
    assertThat(auditCount(spaceId, "TASK_ASSIGNEE_CLEARED")).isZero();
  }

  @Test
  void keepOneEventAndRevokeTheOther() throws Exception {
    UUID spaceId = space();
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID keptId = event(spaceId, "Kept", "ACTIVE");
    UUID revokedId = event(spaceId, "Revoked", "ACTIVE");
    eventUser(spaceId, keptId, staffId, "STAFF");
    eventUser(spaceId, revokedId, staffId, "STAFF");
    grant(spaceId, keptId, staffId);
    grant(spaceId, revokedId, staffId);
    UUID doneId = task(spaceId, revokedId, staffId, "DONE");
    Cookie session = login(staffId);

    JsonNode preview = preview(session, spaceId, "req-preview-keep");
    assertThat(preview.get("leaveBlocked").asBoolean()).isFalse();
    assertThat(preview.get("blockReason").isNull()).isTrue();
    assertThat(preview.get("events")).hasSize(2);
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("ACTIVE");
    assertThat(permissionCount(keptId, staffId)).isEqualTo(1);

    postLeave(session, spaceId, "{\"keepEventIds\":[\"" + keptId + "\"]}", "req-leave-keep")
        .andExpect(status().isOk())
        .andExpect(header().string("X-Request-Id", "req-leave-keep"));

    mvc.perform(get(eventPath(spaceId, keptId)).cookie(session).header("X-Request-Id", "req-kept"))
        .andExpect(status().isOk())
        .andExpect(header().string("X-Request-Id", "req-kept"))
        .andExpect(jsonPath("$.eventId").value(keptId.toString()))
        .andExpect(jsonPath("$.name").value("Kept"));
    problem(
        mvc.perform(
            get(eventPath(spaceId, revokedId))
                .cookie(session)
                .header("X-Request-Id", "req-revoked")),
        403,
        "NOT_A_MEMBER",
        "req-revoked");
    problem(
        mvc.perform(
            get(spacePath(spaceId)).cookie(session).header("X-Request-Id", "req-space-left")),
        403,
        "NOT_A_MEMBER",
        "req-space-left");
    assertThat(eventRole(keptId, staffId)).isEqualTo("STAFF");
    assertThat(permissionCount(keptId, staffId)).isEqualTo(1);
    assertThat(operatorCount(revokedId, staffId)).isZero();
    assertThat(permissionCount(revokedId, staffId)).isZero();
    assertThat(assignee(doneId)).isNull();
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("LEFT");
    problem(
        mvc.perform(
            get(previewPath(spaceId)).cookie(session).header("X-Request-Id", "req-preview-after")),
        403,
        "NOT_A_MEMBER",
        "req-preview-after");
  }

  @Test
  void openTasksOnAKeptEventDoNotBlockAndStayAssigned() throws Exception {
    // DEC-124: only events the person stops seeing count for RESPONSIBILITY.
    UUID spaceId = space();
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID keptId = event(spaceId, "Kept", "ACTIVE");
    UUID droppedId = event(spaceId, "Dropped", "ACTIVE");
    eventUser(spaceId, keptId, staffId, "STAFF");
    eventUser(spaceId, droppedId, staffId, "STAFF");
    UUID openId = task(spaceId, keptId, staffId, "TODO");
    UUID doingId = task(spaceId, keptId, staffId, "DOING");
    Cookie session = login(staffId);

    JsonNode preview = preview(session, spaceId, "req-preview-open-kept");
    assertThat(preview.get("leaveBlocked").asBoolean()).isFalse();
    assertThat(preview.get("blockReason").isNull()).isTrue();

    postLeave(session, spaceId, "{\"keepEventIds\":[\"" + keptId + "\"]}", "req-leave-open-kept")
        .andExpect(status().isOk());

    assertThat(memberStatus(spaceId, staffId)).isEqualTo("LEFT");
    assertThat(eventRole(keptId, staffId)).isEqualTo("STAFF");
    assertThat(assignee(openId)).isEqualTo(staffId);
    assertThat(assignee(doingId)).isEqualTo(staffId);
    assertThat(operatorCount(droppedId, staffId)).isZero();
    assertThat(auditCount(spaceId, AuditActions.TASK_ASSIGNEE_CLEARED)).isZero();
  }

  @Test
  void openTasksOnAnEventThePersonStopsSeeingBlock() throws Exception {
    UUID spaceId = space();
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID keptId = event(spaceId, "Kept", "ACTIVE");
    UUID droppedId = event(spaceId, "Dropped", "ACTIVE");
    eventUser(spaceId, keptId, staffId, "STAFF");
    eventUser(spaceId, droppedId, staffId, "STAFF");
    UUID openId = task(spaceId, droppedId, staffId, "TODO");
    Cookie session = login(staffId);

    problem(
        postLeave(
            session, spaceId, "{\"keepEventIds\":[\"" + keptId + "\"]}", "req-leave-open-drop"),
        409,
        "RESPONSIBILITY",
        "req-leave-open-drop");
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-leave-open-none"),
        409,
        "RESPONSIBILITY",
        "req-leave-open-none");
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("ACTIVE");
    assertThat(operatorCount(droppedId, staffId)).isEqualTo(1);
    assertThat(assignee(openId)).isEqualTo(staffId);
    assertThat(auditCount(spaceId)).isZero();
  }

  @Test
  void openTasksOnAnAcceptedHandoverEventBlockInThePreview() throws Exception {
    // The preview has no choice yet: an event that cannot be kept still blocks on open tasks.
    UUID spaceId = space();
    member(spaceId, "Space Owner", "OWNER");
    UUID fromId = member(spaceId, "From", "MEMBER");
    UUID toId = member(spaceId, "To", "MEMBER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, fromId, "OWNER");
    eventUser(spaceId, eventId, toId, "MANAGER");
    task(spaceId, eventId, fromId, "TODO");
    UUID transferId = pending(spaceId, eventId, fromId, toId);
    transfers.accept(spaceId, transferId, toId);
    Cookie session = login(fromId);

    JsonNode preview = preview(session, spaceId, "req-preview-handover-open");
    assertThat(preview.get("blockReason").asString()).isEqualTo("RESPONSIBILITY");
  }

  @Test
  void archivedNonOwnerCanLeave() throws Exception {
    UUID spaceId = space();
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID eventId = event(spaceId, "Archived gathering", "ARCHIVED");
    eventUser(spaceId, eventId, staffId, "STAFF");
    Cookie session = login(staffId);

    MvcResult result =
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-archived")
            .andExpect(status().isOk())
            .andExpect(header().string("X-Request-Id", "req-archived"))
            .andReturn();
    assertThat(result.getResponse().getContentAsString()).doesNotContain("EVENT_ARCHIVED");
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("LEFT");
    assertThat(operatorCount(eventId, staffId)).isZero();
  }

  @Test
  void missingAndForeignKeepListsChangeNothing() throws Exception {
    UUID spaceId = space();
    UUID otherSpaceId = space();
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    member(spaceId, "Space Owner", "OWNER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    UUID otherEventId = event(otherSpaceId, "Elsewhere", "ACTIVE");
    eventUser(spaceId, eventId, staffId, "STAFF");
    Cookie session = login(staffId);

    problem(
        postLeave(session, spaceId, "{}", "req-missing-keep"),
        400,
        "VALIDATION_FAILED",
        "req-missing-keep");
    problem(
        postLeave(
            session, spaceId, "{\"keepEventIds\":[\"" + otherEventId + "\"]}", "req-foreign-keep"),
        400,
        "VALIDATION_FAILED",
        "req-foreign-keep");
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("ACTIVE");
    assertThat(eventRole(eventId, staffId)).isEqualTo("STAFF");
    assertThat(auditCount(spaceId)).isZero();
  }

  @Test
  void inactiveMemberIsNotAMemberOnBothRoutes() throws Exception {
    UUID spaceId = space();
    UUID staffId = member(spaceId, "Former", "MEMBER");
    UUID eventId = event(spaceId, "Gathering", "ACTIVE");
    eventUser(spaceId, eventId, staffId, "STAFF");
    jdbc.update(
        "UPDATE members SET status = 'LEFT' WHERE space_id = ? AND user_id = ?", spaceId, staffId);
    Cookie session = login(staffId);

    problem(
        mvc.perform(
            get(previewPath(spaceId)).cookie(session).header("X-Request-Id", "req-left-preview")),
        403,
        "NOT_A_MEMBER",
        "req-left-preview");
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-left-leave"),
        403,
        "NOT_A_MEMBER",
        "req-left-leave");
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("LEFT");
    assertThat(eventRole(eventId, staffId)).isEqualTo("STAFF");
  }

  @Test
  void aCallerWithNoMembershipRowIsNotFound() throws Exception {
    UUID spaceId = space();
    UUID outsiderId = member(space(), "Outsider", "MEMBER");
    Cookie session = login(outsiderId);

    problem(
        mvc.perform(
            get(previewPath(spaceId)).cookie(session).header("X-Request-Id", "req-absent-preview")),
        404,
        "RESOURCE_NOT_FOUND",
        "req-absent-preview");
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-absent-leave"),
        404,
        "RESOURCE_NOT_FOUND",
        "req-absent-leave");
  }

  @Test
  void soleMemberLeaveDeletesTheSpaceAndEverythingInIt() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Only Owner", "OWNER");
    UUID formerId = member(spaceId, "Former", "MEMBER");
    jdbc.update(
        "UPDATE members SET status = 'LEFT' WHERE space_id = ? AND user_id = ?", spaceId, formerId);
    UUID draftId = event(spaceId, "Draft retreat", "DRAFT");
    UUID endedId = event(spaceId, "Ended retreat", "ENDED");
    UUID trashedId = event(spaceId, "Trashed retreat", "ARCHIVED");
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = ? WHERE id = ?", ownerId, trashedId);
    for (UUID eventId : List.of(draftId, endedId, trashedId)) {
      eventUser(spaceId, eventId, ownerId, "OWNER");
    }
    // A former member who kept an event is still its operator.
    eventUser(spaceId, endedId, formerId, "STAFF");
    grant(spaceId, endedId, formerId);
    task(spaceId, draftId, ownerId, "TODO");
    UUID invitationId = invitation(spaceId, ownerId);
    tx.executeWithoutResult(status -> notifications.memberLeft(spaceId, formerId));
    UUID otherSpaceId = space();
    UUID otherOwnerId = member(otherSpaceId, "Other Owner", "OWNER");
    UUID otherEventId = event(otherSpaceId, "Elsewhere", "DRAFT");
    eventUser(otherSpaceId, otherEventId, otherOwnerId, "OWNER");
    UUID otherInvitationId = invitation(otherSpaceId, otherOwnerId);
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-sole-preview");
    assertThat(preview.propertyNames())
        .containsExactly("leaveBlocked", "blockReason", "deletesSpace", "events", "activeEvents");
    assertThat(preview.get("leaveBlocked").asBoolean()).isFalse();
    assertThat(preview.get("blockReason").isNull()).isTrue();
    assertThat(preview.get("deletesSpace").asBoolean()).isTrue();
    assertThat(preview.get("events")).isEmpty();
    assertThat(preview.get("activeEvents")).isEmpty();

    // Without the explicit choice nothing is deleted.
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-sole-unconfirmed"),
        400,
        "VALIDATION_FAILED",
        "req-sole-unconfirmed",
        "deleteSpace");
    problem(
        postLeave(session, spaceId, "{\"deleteSpace\":\"yes\"}", "req-sole-bad"),
        400,
        "VALIDATION_FAILED",
        "req-sole-bad",
        "deleteSpace");
    assertThat(rowsWithSpace(spaceId)).isPositive();

    postLeave(session, spaceId, "{\"deleteSpace\":true}", "req-sole-leave")
        .andExpect(status().isOk())
        .andExpect(header().string("X-Request-Id", "req-sole-leave"));

    assertThat(spaceCount(spaceId)).isZero();
    assertThat(rowsWithSpace(spaceId)).isZero();
    assertThat(auditCount(spaceId)).isEqualTo(1);
    assertThat(auditCount(spaceId, AuditActions.SPACE_DELETED)).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT detail->>'deletedEvents' FROM audit_logs WHERE space_id = ?",
                String.class,
                spaceId))
        .isEqualTo("3");
    assertThat(invitationCount(invitationId)).isZero();
    // The other organization is untouched.
    assertThat(spaceCount(otherSpaceId)).isEqualTo(1);
    assertThat(memberStatus(otherSpaceId, otherOwnerId)).isEqualTo("ACTIVE");
    assertThat(eventRole(otherEventId, otherOwnerId)).isEqualTo("OWNER");
    assertThat(invitationCount(otherInvitationId)).isEqualTo(1);

    MvcResult spaces =
        mvc.perform(get("/api/v1/operator/spaces").cookie(session))
            .andExpect(status().isOk())
            .andReturn();
    assertThat(spaces.getResponse().getContentAsString()).doesNotContain(spaceId.toString());
    problem(
        mvc.perform(
            get(previewPath(spaceId)).cookie(session).header("X-Request-Id", "req-sole-after")),
        404,
        "RESOURCE_NOT_FOUND",
        "req-sole-after");
  }

  @Test
  void soleMemberWithARunningEventIsBlockedAndSeesItsName() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Only Owner", "OWNER");
    UUID runningId = event(spaceId, "Winter retreat", "ACTIVE");
    UUID draftId = event(spaceId, "Draft retreat", "DRAFT");
    eventUser(spaceId, runningId, ownerId, "OWNER");
    eventUser(spaceId, draftId, ownerId, "OWNER");
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-active-preview");
    assertThat(preview.get("leaveBlocked").asBoolean()).isTrue();
    assertThat(preview.get("blockReason").asString()).isEqualTo("ACTIVE_EVENT");
    assertThat(preview.get("deletesSpace").asBoolean()).isTrue();
    assertThat(preview.get("activeEvents")).hasSize(1);
    JsonNode running = preview.get("activeEvents").get(0);
    assertThat(running.propertyNames()).containsExactly("eventId", "name");
    assertThat(running.get("eventId").asString()).isEqualTo(runningId.toString());
    assertThat(running.get("name").asString()).isEqualTo("Winter retreat");

    problem(
        postLeave(session, spaceId, "{\"deleteSpace\":true}", "req-active-leave"),
        409,
        "ACTIVE_EVENT",
        "req-active-leave");
    assertThat(spaceCount(spaceId)).isEqualTo(1);
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");
    assertThat(eventRole(draftId, ownerId)).isEqualTo("OWNER");
    assertThat(auditCount(spaceId)).isZero();
  }

  @Test
  void withAnotherActiveMemberTheLastOwnerRuleStays() throws Exception {
    UUID spaceId = space();
    UUID ownerId = member(spaceId, "Only Owner", "OWNER");
    member(spaceId, "Member", "MEMBER");
    Cookie session = login(ownerId);

    JsonNode preview = preview(session, spaceId, "req-other-preview");
    assertThat(preview.get("blockReason").asString()).isEqualTo("LAST_OWNER");
    assertThat(preview.get("deletesSpace").asBoolean()).isFalse();
    assertThat(preview.get("activeEvents")).isEmpty();

    problem(
        postLeave(session, spaceId, "{\"deleteSpace\":true}", "req-other-delete"),
        409,
        "LAST_OWNER",
        "req-other-delete");
    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[]}", "req-other-leave"),
        409,
        "LAST_OWNER",
        "req-other-leave");
    assertThat(spaceCount(spaceId)).isEqualTo(1);
    assertThat(memberStatus(spaceId, ownerId)).isEqualTo("ACTIVE");
  }

  @Test
  void deleteSpaceIsRefusedWhenSomeoneElseIsStillAMember() throws Exception {
    UUID spaceId = space();
    member(spaceId, "Space Owner", "OWNER");
    UUID staffId = member(spaceId, "Staff", "MEMBER");
    Cookie session = login(staffId);

    problem(
        postLeave(session, spaceId, "{\"keepEventIds\":[],\"deleteSpace\":true}", "req-stale"),
        400,
        "VALIDATION_FAILED",
        "req-stale",
        "deleteSpace");
    assertThat(spaceCount(spaceId)).isEqualTo(1);
    assertThat(memberStatus(spaceId, staffId)).isEqualTo("ACTIVE");
  }

  private JsonNode preview(Cookie session, UUID spaceId, String requestId) throws Exception {
    MvcResult result =
        mvc.perform(get(previewPath(spaceId)).cookie(session).header("X-Request-Id", requestId))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Request-Id", requestId))
            .andReturn();
    return json.readTree(result.getResponse().getContentAsString());
  }

  private ResultActions postLeave(Cookie session, UUID spaceId, String body, String requestId) {
    MockHttpServletRequestBuilder request =
        post(leavePath(spaceId))
            .cookie(session, new Cookie(CSRF_COOKIE, CSRF))
            .header(CSRF_HEADER, CSRF)
            .header("X-Request-Id", requestId)
            .contentType(MediaType.APPLICATION_JSON);
    if (body != null) {
      request.content(body);
    }
    try {
      return mvc.perform(request);
    } catch (Exception exception) {
      throw new IllegalStateException(exception);
    }
  }

  private String problemBody(ResultActions actions, int httpStatus, String code, String requestId)
      throws Exception {
    MvcResult result =
        problem(actions, httpStatus, code, requestId)
            .andExpect(jsonPath("$.errors").doesNotExist())
            .andReturn();
    return result.getResponse().getContentAsString();
  }

  private ResultActions problem(
      ResultActions actions, int httpStatus, String code, String requestId) throws Exception {
    return problem(actions, httpStatus, code, requestId, "keepEventIds");
  }

  private ResultActions problem(
      ResultActions actions, int httpStatus, String code, String requestId, String field)
      throws Exception {
    ResultActions result =
        actions
            .andExpect(status().is(httpStatus))
            .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.code").value(code))
            .andExpect(jsonPath("$.traceId").value(requestId))
            .andExpect(header().string("X-Request-Id", requestId));
    if (httpStatus == 400) {
      result.andExpect(jsonPath("$.errors[0].field").value(field));
    }
    return result;
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie(CSRF_COOKIE, CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private UUID member(UUID spaceId, String displayName, String role) {
    UUID userId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", userId, displayName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
    return userId;
  }

  private UUID space() {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Green Grove");
    return spaceId;
  }

  private UUID event(UUID spaceId, String name, String lifecycle) {
    UUID eventId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)
        VALUES (?, ?, ?, ?, 0)
        """,
        eventId,
        spaceId,
        name,
        lifecycle);
    return eventId;
  }

  private void eventUser(UUID spaceId, UUID eventId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        spaceId,
        eventId,
        userId,
        role);
  }

  private UUID task(UUID spaceId, UUID eventId, UUID assigneeId, String status) {
    UUID taskId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO tasks (id, space_id, event_id, title, status)
        VALUES (?, ?, ?, 'Open work', ?)
        """,
        taskId,
        spaceId,
        eventId,
        status);
    if (assigneeId != null) {
      jdbc.update(
          "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
              + " SELECT space_id, event_id, id, ?, true FROM tasks WHERE id = ?",
          assigneeId,
          taskId);
    }
    return taskId;
  }

  private void grant(UUID spaceId, UUID eventId, UUID userId) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, 'TASK_WRITE', 'GRANT', ?, now())
        """,
        spaceId,
        eventId,
        userId,
        userId);
  }

  private UUID pending(UUID spaceId, UUID eventId, UUID fromUserId, UUID toUserId) {
    UUID transferId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO owner_transfers (id, space_id, event_id, from_user_id, to_user_id, status)
        VALUES (?, ?, ?, ?, ?, 'PENDING')
        """,
        transferId,
        spaceId,
        eventId,
        fromUserId,
        toUserId);
    return transferId;
  }

  private String memberStatus(UUID spaceId, UUID userId) {
    return jdbc.queryForObject(
        "SELECT status FROM members WHERE space_id = ? AND user_id = ?",
        String.class,
        spaceId,
        userId);
  }

  private String eventRole(UUID eventId, UUID userId) {
    return jdbc.queryForObject(
        "SELECT role FROM event_users WHERE event_id = ? AND user_id = ?",
        String.class,
        eventId,
        userId);
  }

  private int operatorCount(UUID eventId, UUID userId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM event_users WHERE event_id = ? AND user_id = ?",
        Integer.class,
        eventId,
        userId);
  }

  private int permissionCount(UUID eventId, UUID userId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM event_user_permissions WHERE event_id = ? AND user_id = ?",
        Integer.class,
        eventId,
        userId);
  }

  private String transferStatus(UUID transferId) {
    return jdbc.queryForObject(
        "SELECT status FROM owner_transfers WHERE id = ?", String.class, transferId);
  }

  private UUID assignee(UUID taskId) {
    return jdbc.query(
            "SELECT (SELECT min(a.user_id::text) FROM task_assignees a WHERE a.task_id ="
                + " t.id)::uuid FROM tasks t WHERE t.id = ?",
            (rs, row) -> rs.getObject(1, UUID.class),
            taskId)
        .getFirst();
  }

  private UUID invitation(UUID spaceId, UUID invitedBy) {
    UUID id = UUID.randomUUID();
    Timestamp now = Timestamp.from(Instant.now());
    jdbc.update(
        """
        INSERT INTO space_invitations (id, space_id, email_normalized, role, token_hash, status,
                                       expires_at, invited_by, created_at, updated_at)
        VALUES (?, ?, ?, 'MEMBER', ?, 'PENDING', ?, ?, ?, ?)
        """,
        id,
        spaceId,
        id + "@example.com",
        "hash-" + id,
        Timestamp.from(Instant.now().plus(7, ChronoUnit.DAYS)),
        invitedBy,
        now,
        now);
    return id;
  }

  private int invitationCount(UUID invitationId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM space_invitations WHERE id = ?", Integer.class, invitationId);
  }

  private int spaceCount(UUID spaceId) {
    return jdbc.queryForObject("SELECT count(*) FROM spaces WHERE id = ?", Integer.class, spaceId);
  }

  /** Rows with this {@code space_id} in every table but the ones kept on purpose. */
  private int rowsWithSpace(UUID spaceId) {
    List<String> tables =
        jdbc.queryForList(
            """
            SELECT table_name FROM information_schema.columns
            WHERE table_schema = 'public' AND column_name = 'space_id'
            """,
            String.class);
    int total = 0;
    for (String table : tables) {
      if (SpaceDeletion.KEPT.contains(table)) {
        continue;
      }
      total +=
          jdbc.queryForObject(
              "SELECT count(*) FROM " + table + " WHERE space_id = ?", Integer.class, spaceId);
    }
    return total;
  }

  private int auditCount(UUID spaceId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE space_id = ?", Integer.class, spaceId);
  }

  private int auditCount(UUID spaceId, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE space_id = ? AND action = ?",
        Integer.class,
        spaceId,
        action);
  }

  private static String previewPath(UUID spaceId) {
    return "/api/v1/operator/spaces/" + spaceId + "/me/leave-preview";
  }

  private static String leavePath(UUID spaceId) {
    return "/api/v1/operator/spaces/" + spaceId + "/me/leave";
  }

  private static String spacePath(UUID spaceId) {
    return "/api/v1/operator/spaces/" + spaceId;
  }

  private static String eventPath(UUID spaceId, UUID eventId) {
    return "/api/v1/operator/spaces/" + spaceId + "/events/" + eventId;
  }
}
