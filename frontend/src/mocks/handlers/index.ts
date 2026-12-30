import { applicationHandlers } from "./applications";
import { checkInHandlers } from "./checkIns";
import { entryHandlers } from "./entry";
import { eventHandlers } from "./events";
import { feeHandlers } from "./fees";
import { questionHandlers } from "./questions";
import { attendanceCheckHandlers } from "./attendanceCheck";
import { capacityHandlers } from "./capacity";
import { expenseHandlers } from "./expenses";
import { emergencyContactHandlers } from "./emergencyContacts";
import { formHandlers } from "./forms";
import { groupHandlers } from "./groups";
import { historyHandlers } from "./history";
import { invitationHandlers } from "./invitations";
import { lifecycleHandlers } from "./lifecycle";
import { mealCountHandlers } from "./mealCounts";
import { designAiHandlers } from "./designAi";
import { eventDesignHandlers } from "./eventDesigns";
import { nameTagHandlers } from "./nameTags";
import { notificationHandlers } from "./notifications";
import { retrospectiveHandlers } from "./retrospective";
import { privacyCleanupHandlers } from "./privacyCleanup";
import { surveyHandlers } from "./survey";
import { rosterSheetHandlers } from "./rosterSheet";
import { roomBoardHandlers } from "./roomBoard";
import { headcountHandlers } from "./headcounts";
import { rideHandlers } from "./rides";
import { scheduleHandlers } from "./schedule";
import { formImportHandlers } from "./formImport";
import { schedulePasteHandlers } from "./schedulePaste";
import { sheetChatHandlers } from "./sheetChat";
import { noticeHandlers } from "./notices";
import { noticePolishHandlers } from "./noticePolish";
import { groupAutoAssignHandlers } from "./groupAutoAssign";
import { groupSeparationHandlers } from "./groupSeparations";
import { groupTogetherHandlers } from "./groupTogethers";
import { retrospectiveDraftHandlers } from "./retrospectiveDraft";
import { taskSuggestHandlers } from "./taskSuggest";
import { shareCardHandlers } from "./shareCard";
import { eventPlanHandlers } from "./eventPlan";
import { eventOverviewHandlers } from "./eventOverview";
import { nextStepHandlers } from "./nextSteps";
import { oneLineHandlers } from "./oneLine";
import { askHandlers } from "./ask";
import { aiCreditHandlers } from "./aiCredits";
import { operatorHandlers } from "./operators";
import { ownNameHandlers } from "./ownName";
import { participantHandlers } from "./participant";
import { participantCheckInHandlers } from "./participantCheckIn";
import { participantGroupHandlers } from "./participantGroup";
import { participantHomeHandlers } from "./participantHome";
import { participantNotificationHandlers } from "./participantNotifications";
import { participantRoomHandlers } from "./participantRooms";
import { sessionHandlers } from "./session";
import { spaceHandlers } from "./spaces";
import { spaceInvitationHandlers } from "./spaceInvitations";
import { spaceNotificationHandlers } from "./spaceNotifications";
import { taskHandlers } from "./tasks";
import { teamHandlers } from "./teams";

export const handlers = [
  ...sessionHandlers,
  ...spaceHandlers,
  ...eventHandlers,
  ...feeHandlers,
  ...questionHandlers,
  ...capacityHandlers,
  ...attendanceCheckHandlers,
  ...expenseHandlers,
  ...emergencyContactHandlers,
  ...operatorHandlers,
  ...ownNameHandlers,
  ...invitationHandlers,
  ...spaceInvitationHandlers,
  ...spaceNotificationHandlers,
  ...taskHandlers,
  ...teamHandlers,
  ...formHandlers,
  ...entryHandlers,
  ...shareCardHandlers,
  ...participantHandlers,
  ...participantCheckInHandlers,
  ...participantGroupHandlers,
  ...participantHomeHandlers,
  ...participantNotificationHandlers,
  ...participantRoomHandlers,
  ...applicationHandlers,
  ...mealCountHandlers,
  ...designAiHandlers,
  ...eventDesignHandlers,
  ...nameTagHandlers,
  ...lifecycleHandlers,
  ...retrospectiveHandlers,
  ...privacyCleanupHandlers,
  ...surveyHandlers,
  ...rosterSheetHandlers,
  ...noticeHandlers,
  ...noticePolishHandlers,
  ...groupAutoAssignHandlers,
  ...groupSeparationHandlers,
  ...groupTogetherHandlers,
  ...retrospectiveDraftHandlers,
  ...taskSuggestHandlers,
  ...eventPlanHandlers,
  ...eventOverviewHandlers,
  ...nextStepHandlers,
  ...oneLineHandlers,
  ...askHandlers,
  ...aiCreditHandlers,
  ...checkInHandlers,
  ...groupHandlers,
  ...roomBoardHandlers,
  // Before rides: `rides/:rideId/lead`.
  ...headcountHandlers,
  ...rideHandlers,
  ...scheduleHandlers,
  ...schedulePasteHandlers,
  ...formImportHandlers,
  ...sheetChatHandlers,
  ...notificationHandlers,
  ...historyHandlers,
];
