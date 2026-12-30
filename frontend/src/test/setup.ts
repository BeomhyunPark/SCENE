import { resetNotificationStore } from "../mocks/notificationStore";
import { resetSeenRevisionStore } from "../mocks/seenRevisionStore";
import { resetSpaceNotificationStore } from "../mocks/spaceNotificationStore";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll } from "vitest";
import { resetEntryStore } from "../mocks/entryStore";
import { clearOfflineSnapshot } from "../components/participant/offlineSnapshot";
import { server } from "../mocks/server";
import { resetOperatorSession } from "../mocks/handlers/session";
import { resetFormStore } from "../mocks/formStore";
import { resetInvitationStore } from "../mocks/invitationStore";
import { resetMailOutbox } from "../mocks/mailOutbox";
import { resetSpaceInvitationStore } from "../mocks/spaceInvitationStore";
import { resetOperatorStore } from "../mocks/operatorStore";
import { resetEventFeatures } from "../mocks/handlers/events";
import { resetAskStore } from "../mocks/askStore";
import { resetFeeStore } from "../mocks/feeStore";
import { resetQuestionStore } from "../mocks/questionStore";
import { resetCapacityStore } from "../mocks/capacityStore";
import { resetExpenseStore } from "../mocks/expenseStore";
import { resetShareCardStore } from "../mocks/shareCardStore";
import { resetParticipantStore } from "../mocks/participantStore";
import { resetPrivacyCleanups } from "../mocks/handlers/privacyCleanup";
import { resetParticipantFeedStore } from "../mocks/participantFeedStore";
import { resetEmergencyContactStore } from "../mocks/emergencyContactStore";
import { resetParticipantRoomStore } from "../mocks/participantRoomStore";
import { resetParticipantCheckInStore } from "../mocks/participantCheckInStore";
import { resetRetrospectiveStore } from "../mocks/retrospectiveStore";
import { resetSurveyStore } from "../mocks/surveyStore";
import { resetRosterSheetStore } from "../mocks/rosterSheetStore";
import { resetOperationStore } from "../mocks/operationStore";
import { resetCheckInStore } from "../mocks/checkInStore";
import { resetHistoryStore } from "../mocks/historyStore";
import { resetGroupStore } from "../mocks/groupStore";
import { resetSeparationStore } from "../mocks/groupSeparationStore";
import { resetTogetherStore } from "../mocks/groupTogetherStore";
import { resetParticipantSettingsStore } from "../mocks/participantSettingsStore";
import { resetRoomBoardStore } from "../mocks/roomBoardStore";
import { resetHeadcountStore } from "../mocks/headcountStore";
import { resetRideBoardStore } from "../mocks/rideBoardStore";
import { resetScheduleStore } from "../mocks/scheduleStore";
import { setMealCountsNow } from "../mocks/mealCounts";
import { resetNoticeStore } from "../mocks/noticeStore";
import { resetParticipantNotificationStore } from "../mocks/participantNotificationStore";
import { resetTaskStore } from "../mocks/taskStore";
import { resetTeamStore } from "../mocks/teamStore";
import { resetDesignDraftStore } from "../mocks/designDraftStore";
import { resetEventDesignStore } from "../mocks/eventDesignStore";
import { resetScheduleChoiceStore } from "../mocks/scheduleChoiceStore";
import { resetNameTagTemplateStore } from "../mocks/nameTagTemplateStore";
import { resetLastActiveStore } from "../mocks/lastActiveStore";
import { deliveryTiming } from "../components/checkInDelivery";
import { resetChosenSpace } from "../api/currentSpace";

/** Check-in retries (#287) wait 1·2·4 s in the app; tests that want real waits set their own. */
const TEST_RETRY_DELAYS_MS = [1, 1, 1];

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
  deliveryTiming.retryDelaysMs = TEST_RETRY_DELAYS_MS;
});

afterEach(() => {
  cleanup();
  // Answers kept on the device by the public form (#1420) must not reach the next test.
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith("scene.applyDraft.")) window.localStorage.removeItem(key);
  }
  server.resetHandlers();
  resetOperatorSession();
  resetChosenSpace();
  resetOperatorStore();
  resetEventFeatures();
  resetFeeStore();
  resetQuestionStore();
  resetCapacityStore();
  resetExpenseStore();
  resetShareCardStore();
  resetEmergencyContactStore();
  resetTaskStore();
  resetTeamStore();
  resetDesignDraftStore();
  resetEventDesignStore();
  resetScheduleChoiceStore();
  resetNameTagTemplateStore();
  resetLastActiveStore();
  resetRetrospectiveStore();
  resetSurveyStore();
  resetEntryStore();
  resetRosterSheetStore();
  resetOperationStore();
  resetCheckInStore();
  resetHistoryStore();
  resetGroupStore();
  resetSeparationStore();
  resetTogetherStore();
  resetParticipantSettingsStore();
  resetRoomBoardStore();
  resetHeadcountStore();
  resetRideBoardStore();
  resetScheduleStore();
  setMealCountsNow(null);
  resetNoticeStore();
  resetParticipantStore();
  resetPrivacyCleanups();
  resetParticipantFeedStore();
  resetParticipantRoomStore();
  resetNotificationStore();
  resetSeenRevisionStore();
  resetSpaceNotificationStore();
  resetParticipantNotificationStore();
  resetParticipantCheckInStore();
  resetFormStore();
  resetInvitationStore();
  resetAskStore();
  resetMailOutbox();
  resetSpaceInvitationStore();
  deliveryTiming.retryDelaysMs = TEST_RETRY_DELAYS_MS;
  window.history.replaceState(null, "", window.location.pathname);
  document.cookie = "XSRF-TOKEN=; Path=/; Max-Age=0";
  // B6 (#549): a participant test leaves an offline copy; the next test must not open from it.
  clearOfflineSnapshot();
});

afterAll(() => {
  server.close();
});
