package app.scene.space.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.support.PostgresTestcontainer;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Organization notifications (#604): made inside the action's transaction, told to the active
 * OWNERs except the person who acted, read only by an OWNER of that organization.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class SpaceNotificationsIT {

  @Autowired SpaceNotifications notifications;
  @Autowired JdbcTemplate jdbc;
  @Autowired TransactionTemplate transactions;

  UUID space;
  UUID owner;
  UUID otherOwner;
  UUID admin;
  UUID member;
  UUID left;
  UUID outsider;

  @BeforeEach
  void world() {
    space = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, '조직')", space);
    owner = user("오너");
    otherOwner = user("다른오너");
    admin = user("관리자");
    member = user("멤버");
    left = user("떠난오너");
    outsider = user("바깥사람");
    join(owner, "OWNER", "ACTIVE");
    join(otherOwner, "OWNER", "ACTIVE");
    join(admin, "ADMIN", "ACTIVE");
    join(member, "MEMBER", "ACTIVE");
    join(left, "OWNER", "LEFT");
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void join(UUID userId, String role, String status) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role, status) VALUES (?, ?, ?, ?)",
        space,
        userId,
        role,
        status);
  }

  private long rows(UUID userId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM space_notifications WHERE space_id = ? AND recipient_user_id = ?",
        Long.class,
        space,
        userId);
  }

  @Test
  void toldToActiveOwnersExceptTheActor() {
    UUID eventId = UUID.randomUUID();
    transactions.executeWithoutResult(
        status -> notifications.eventCreated(space, owner, eventId, "겨울 수련회"));

    assertThat(rows(owner)).isZero();
    assertThat(rows(otherOwner)).isEqualTo(1);
    assertThat(rows(admin)).isZero();
    assertThat(rows(member)).isZero();
    assertThat(rows(left)).isZero();

    SpaceNotificationPage page = notifications.page(otherOwner, space, null, null);
    assertThat(page.unreadCount()).isEqualTo(1);
    SpaceNotification item = page.items().get(0);
    assertThat(item.kind()).isEqualTo("SPACE_EVENT_CREATED");
    assertThat(item.target().type()).isEqualTo("EVENT");
    assertThat(item.target().id()).isEqualTo(eventId);
    assertThat(item.title()).isEqualTo("새 행사가 만들어졌어요");
    assertThat(item.body()).isEqualTo("겨울 수련회 · 오너 님");
    assertThat(item.readAt()).isNull();
  }

  @Test
  void memberJoinedAndLeftNameThePersonAndSkipThem() {
    transactions.executeWithoutResult(status -> notifications.memberJoined(space, member));
    transactions.executeWithoutResult(status -> notifications.memberLeft(space, member));

    List<SpaceNotification> items = notifications.page(owner, space, null, null).items();
    assertThat(items).extracting(SpaceNotification::kind)
        .containsExactly("SPACE_MEMBER_LEFT", "SPACE_MEMBER_JOINED");
    assertThat(items.get(0).body()).isEqualTo("멤버 님");
    assertThat(items.get(1).body()).isEqualTo("멤버 님이 초대를 수락했어요");
    assertThat(items.get(1).target().id()).isEqualTo(member);
    assertThat(rows(member)).isZero();
  }

  @Test
  void rolledBackActionLeavesNothing() {
    assertThatThrownBy(
            () ->
                transactions.executeWithoutResult(
                    status -> {
                      notifications.memberJoined(space, member);
                      throw new IllegalStateException("rolled back");
                    }))
        .isInstanceOf(IllegalStateException.class);
    assertThat(rows(owner)).isZero();
  }

  @Test
  void pagesNewestFirstAndReadsOnlyTheOwnersOwn() {
    for (int i = 0; i < 3; i++) {
      UUID eventId = UUID.randomUUID();
      String name = "행사" + i;
      transactions.executeWithoutResult(
          status -> notifications.eventCreated(space, otherOwner, eventId, name));
    }
    transactions.executeWithoutResult(
        status -> notifications.eventCreated(space, owner, UUID.randomUUID(), "내 행사"));

    SpaceNotificationPage first = notifications.page(owner, space, null, "2");
    assertThat(first.items()).hasSize(2);
    assertThat(first.items().get(0).seq()).isGreaterThan(first.items().get(1).seq());
    assertThat(first.unreadCount()).isEqualTo(3);
    assertThat(first.nextBefore()).isEqualTo(first.items().get(1).seq());
    SpaceNotificationPage second = notifications.page(owner, space, first.nextBefore().toString(), "2");
    assertThat(second.items()).hasSize(1);
    assertThat(second.nextBefore()).isNull();

    // Another owner's ids change nothing and give the same answer.
    UUID theirs =
        notifications.page(otherOwner, space, null, null).items().get(0).notificationId();
    assertThat(notifications.markRead(owner, space, List.of(theirs), null)).isEqualTo(3);
    assertThat(notifications.unreadCount(otherOwner, space)).isEqualTo(1);

    UUID mine = first.items().get(0).notificationId();
    assertThat(notifications.markRead(owner, space, List.of(mine), null)).isEqualTo(2);
    long newest = first.items().get(0).seq();
    assertThat(notifications.markRead(owner, space, null, newest)).isZero();
    assertThat(notifications.unreadCount(owner, space)).isZero();
    assertThat(notifications.page(owner, space, null, null).items())
        .allSatisfy(item -> assertThat(item.readAt()).isNotNull());
  }

  @Test
  void onlyAnActiveOwnerOfThatOrganizationReads() {
    assertCode(() -> notifications.page(admin, space, null, null), ErrorCode.FORBIDDEN);
    assertCode(() -> notifications.page(member, space, null, null), ErrorCode.FORBIDDEN);
    assertCode(() -> notifications.page(left, space, null, null), ErrorCode.NOT_A_MEMBER);
    assertCode(() -> notifications.page(outsider, space, null, null), ErrorCode.RESOURCE_NOT_FOUND);
    assertCode(() -> notifications.unreadCount(admin, space), ErrorCode.FORBIDDEN);
    assertCode(() -> notifications.markRead(admin, space, null, 1L), ErrorCode.FORBIDDEN);
    assertCode(() -> notifications.page(owner, space, "0", null), ErrorCode.VALIDATION_FAILED);
    assertCode(() -> notifications.page(owner, space, null, "51"), ErrorCode.VALIDATION_FAILED);
  }

  private static void assertCode(Runnable call, ErrorCode code) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            SceneException.class, e -> assertThat(e.code()).isEqualTo(code));
  }
}
