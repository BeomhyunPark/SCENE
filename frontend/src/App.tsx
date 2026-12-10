import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router";
import { createQueryClient } from "./api/queryClient";
import { MockBanner } from "./components/MockBanner";
import { EventCreate } from "./components/EventCreate";
import { EventEnd } from "./components/EventEnd";
import { EventReopen } from "./components/EventReopen";
import { EventPrivacyCleanup } from "./components/EventPrivacyCleanup";
import { EventField } from "./components/EventField";
import { EventPrint } from "./components/EventPrint";
import { EventMeals } from "./components/EventMeals";
import { EventNameTags } from "./components/EventNameTags";
import { EventHistory } from "./components/EventHistory";
import { EventNotifications } from "./components/EventNotifications";
import { OrgNotifications } from "./components/OrgNotifications";
import { EventGroups } from "./components/EventGroups";
import { EventRides } from "./components/EventRides";
import { EventRooms } from "./components/EventRooms";
import { EventHome } from "./components/EventHome";
import { EventRetrospective } from "./components/EventRetrospective";
import { EventSurvey } from "./components/EventSurvey";
import { EventSchedule } from "./components/EventSchedule";
import { EventScheduleItem } from "./components/EventScheduleItem";
import { SchedulePaste } from "./components/SchedulePaste";
import { EventSettings } from "./components/EventSettings";
import { EventList } from "./components/EventList";
import { EventApplication } from "./components/EventApplication";
import { EventApplicationEdit } from "./components/EventApplicationEdit";
import { EventParticipantAdd } from "./components/EventParticipantAdd";
import { EventApplicationSummary } from "./components/EventApplicationSummary";
import { EventFeaturesPage } from "./components/EventFeaturesPage";
import { EventOperators } from "./components/EventOperators";
import { EventParticipation } from "./components/EventParticipation";
import { EventRegistrationSetup } from "./components/EventRegistrationSetup";
import { EventTasks } from "./components/EventTasks";
import { TaskDetail } from "./components/TaskDetail";
import { InvitationAccept } from "./components/InvitationAccept";
import { ParticipantEnter } from "./components/ParticipantEnter";
import { ParticipantResume } from "./components/participant/ParticipantResume";
import { PublicApply } from "./components/PublicApply";
import { EntryRedirect } from "./components/EntryRedirect";
import { SpaceLeave } from "./components/SpaceLeave";
import { SpaceMembers } from "./components/SpaceMembers";
import { SpacePlanPage } from "./components/SpacePlan";
import { SpaceSettings } from "./components/SpaceSettings";
import { RequireOperator } from "./components/RequireOperator";
import { PublicHeader } from "./components/PublicHeader";
import { PublicHome } from "./components/PublicHome";
import { PublicInviteOnly } from "./components/PublicInviteOnly";
import { PublicLogin } from "./components/PublicLogin";
import { PublicPrivacy } from "./components/PublicPrivacy";
import { PublicSignup } from "./components/PublicSignup";
import { PublicFindOrganization } from "./components/PublicFindOrganization";
import { PublicJoinPending } from "./components/PublicJoinPending";
import { PublicForgotPassword } from "./components/PublicForgotPassword";
import { PublicRegisterOrganization } from "./components/PublicRegisterOrganization";
import { PublicResetPassword } from "./components/PublicResetPassword";
import { PublicVerifyEmail } from "./components/PublicVerifyEmail";
import { LoginDone } from "./components/LoginDone";
import { MenuPending } from "./components/MenuPending";
import { EventNotices } from "./components/notices/EventNotices";
import { NoticeDetail } from "./components/notices/NoticeDetail";
import { NoticeEditor } from "./components/notices/NoticeEditor";
import { prototypeScreensEnabled } from "./prototypeScreens";

function Home() {
  return (
    <>
      <PublicHeader login={false} />
      <PublicHome />
    </>
  );
}

function NotFound() {
  return (
    <>
      <PublicHeader />
      <main>
        <p>페이지를 찾을 수 없어요.</p>
      </main>
    </>
  );
}

export function App() {
  const [queryClient] = useState(() => createQueryClient());
  const prototypes = prototypeScreensEnabled();
  const inviteOnly = <Navigate to="/find-organization" replace />;

  return (
    <QueryClientProvider client={queryClient}>
      <MockBanner />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<PublicLogin />} />
        <Route path="/login/done" element={<LoginDone />} />
        <Route path="/privacy" element={<PublicPrivacy />} />
        <Route element={<RequireOperator />}>
          <Route path="/events" element={<EventList />} />
          <Route path="/organization" element={<SpaceSettings />} />
          <Route path="/organization/members" element={<SpaceMembers />} />
          <Route path="/organization/plan" element={<SpacePlanPage />} />
          {/* 멤버 and 설정 became tabs of 조직 (#625); saved addresses still open them. */}
          <Route path="/members" element={<Navigate to="/organization/members" replace />} />
          <Route path="/settings" element={<Navigate to="/organization" replace />} />
          <Route path="/notifications" element={<OrgNotifications />} />
          <Route path="/history" element={<MenuPending title="기록" />} />
          <Route path="/guides" element={<MenuPending title="안내" />} />
          <Route path="/schedule" element={<MenuPending title="일정" />} />
          <Route path="/integrations" element={<MenuPending title="연동" />} />
          {/* Event operation menus live only inside an event (#376); old organization links open the event list. */}
          {["/field", "/tasks", "/participants", "/operators"].map((path) => (
            <Route key={path} path={path} element={<Navigate to="/events" replace />} />
          ))}
          <Route path="/spaces/:spaceId/leave" element={<SpaceLeave />} />
          <Route path="/events/new" element={<EventCreate />} />
          <Route path="/events/:eventId/settings" element={<EventSettings />} />
          {/* 기능 더하기 (#1006), once 다른 기능 시작 at /areas (#266): a saved old address still opens it. */}
          <Route path="/events/:eventId/features" element={<EventFeaturesPage />} />
          <Route path="/events/:eventId/areas" element={<Navigate to="../features" relative="path" replace />} />
          <Route path="/events/:eventId/field" element={<EventField />} />
          <Route path="/events/:eventId/meals" element={<EventMeals />} />
          <Route path="/events/:eventId/print" element={<EventPrint />} />
          <Route path="/events/:eventId/notifications" element={<EventNotifications />} />
          <Route path="/events/:eventId/history" element={<EventHistory />} />
          <Route path="/events/:eventId/groups" element={<EventGroups />} />
          <Route path="/events/:eventId/rooms" element={<EventRooms />} />
          <Route path="/events/:eventId/rides" element={<EventRides />} />
          <Route path="/events/:eventId/schedule" element={<EventSchedule />} />
          <Route path="/events/:eventId/schedule/paste" element={<SchedulePaste />} />
          <Route path="/events/:eventId/schedule/:itemId" element={<EventScheduleItem />} />
          <Route path="/events/:eventId/end" element={<EventEnd />} />
          <Route path="/events/:eventId/reopen" element={<EventReopen />} />
          <Route path="/events/:eventId/privacy" element={<EventPrivacyCleanup />} />
          <Route path="/events/:eventId/retrospective" element={<EventRetrospective />} />
          <Route path="/events/:eventId/survey" element={<EventSurvey />} />
          <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
          <Route path="/events/:eventId/tasks" element={<EventTasks />} />
          <Route path="/events/:eventId/participants/setup" element={<EventRegistrationSetup />} />
          <Route path="/events/:eventId/participants/summary" element={<EventApplicationSummary />} />
          <Route path="/events/:eventId/operators" element={<EventOperators />} />
          <Route path="/events/:eventId/notices" element={<EventNotices />} />
          <Route path="/events/:eventId/notices/new" element={<NoticeEditor />} />
          <Route path="/events/:eventId/notices/:noticeId/edit" element={<NoticeEditor />} />
          <Route path="/events/:eventId/notices/:noticeId" element={<NoticeDetail />} />
          <Route path="/events/:eventId/participants/new" element={<EventParticipantAdd />} />
          <Route path="/events/:eventId/participants/name-tags" element={<EventNameTags />} />
          <Route path="/events/:eventId/participants/:applicationId/edit" element={<EventApplicationEdit />} />
          <Route path="/events/:eventId/participants/:applicationId" element={<EventApplication />} />
          <Route path="/events/:eventId/participants" element={<EventParticipation />} />
          <Route path="/events/:eventId" element={<EventHome />} />
        </Route>
        <Route path="/signup" element={<PublicSignup />} />
        <Route path="/verify-email" element={<PublicVerifyEmail />} />
        <Route path="/find-organization" element={prototypes ? <PublicFindOrganization /> : <PublicInviteOnly />} />
        <Route path="/join-pending" element={prototypes ? <PublicJoinPending /> : inviteOnly} />
        {/* DEC-097 (#584): real in every build; only its sample duplicate hint is a prototype. */}
        <Route path="/register-organization" element={<PublicRegisterOrganization />} />
        <Route path="/forgot-password" element={<PublicForgotPassword />} />
        <Route path="/reset-password" element={<PublicResetPassword />} />
        <Route path="/operator/invitations" element={<InvitationAccept />} />
        <Route path="/e/:code" element={<EntryRedirect />} />
        <Route path="/apply/:eventId/:formId" element={<PublicApply />} />
        {/* B6 (#549): the home-screen start address opens the event this phone opened last. */}
        <Route path="/participate" element={<ParticipantResume />} />
        <Route path="/participate/:eventId/*" element={<ParticipantEnter />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </QueryClientProvider>
  );
}
