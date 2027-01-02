import { useEffect, useMemo, useState, type ReactElement } from "react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Navigate, Route, createRoutesFromChildren, matchRoutes, useLocation, useParams, useRoutes, type RouteObject } from "react-router";
import { PullToRefresh } from "./pwa/PullToRefresh";
import { isApiError } from "./api/errors";
import { createQueryClient, reloadQuery } from "./api/queryClient";
import { queryKeys } from "./api/queryKeys";
import { getWatch } from "./api/watch";
import { ButtonLink } from "./components/ButtonLink";
import { GlassFilter } from "./components/GlassFilter";
import { MockBanner } from "./components/MockBanner";
import { OperatorStatus, RequireOperator } from "./components/RequireOperator";
import { ParticipantFrame } from "./components/ParticipantFrame";
import { RetryButton } from "./components/RetryButton";
import { PublicHeader } from "./components/PublicHeader";
import { PublicHome } from "./components/PublicHome";
import { useSignedInRedirect } from "./components/useSignedInRedirect";
import { prototypeScreensEnabled } from "./prototypeScreens";
import { lazyScreen, preloadAllScreens, type LazyScreen } from "./routes/lazyScreen";
import { applicantBack } from "./components/applicantBack";
import { PublicDarkPage } from "./components/PublicDarkPage";
import { useWideField } from "./components/useWideField";
import { ScreenOutlet } from "./routes/ScreenOutlet";

// Each screen is its own chunk (#1170): operators and participants do not fetch each other's screens.
const EventCreate = lazyScreen(() => import("./components/EventCreate"), "EventCreate");
const EventEnd = lazyScreen(() => import("./components/EventEnd"), "EventEnd");
const EventReopen = lazyScreen(() => import("./components/EventReopen"), "EventReopen");
const EventPrivacyCleanup = lazyScreen(() => import("./components/EventPrivacyCleanup"), "EventPrivacyCleanup");
const EventField = lazyScreen(() => import("./components/EventField"), "EventField");
const EventFieldPractice = lazyScreen(() => import("./components/EventFieldPractice"), "EventFieldPractice");
const EventPrint = lazyScreen(() => import("./components/EventPrint"), "EventPrint");
const EventMeals = lazyScreen(() => import("./components/EventMeals"), "EventMeals");
const HallScreenPage = lazyScreen(() => import("./hallScreen/HallScreenPage"), "HallScreenPage");
const HallScreenDesign = lazyScreen(() => import("./hallScreen/HallScreenDesign"), "HallScreenDesign");
const EventDesignPage = lazyScreen(() => import("./design/EventDesignPage"), "EventDesignPage");
const EventNameTags = lazyScreen(() => import("./components/EventNameTags"), "EventNameTags");
const EventHistory = lazyScreen(() => import("./components/EventHistory"), "EventHistory");
const EventNotifications = lazyScreen(() => import("./components/EventNotifications"), "EventNotifications");
const AiUsage = lazyScreen(() => import("./components/AiUsage"), "AiUsage");
const OrgNotifications = lazyScreen(() => import("./components/OrgNotifications"), "OrgNotifications");
const EventGroups = lazyScreen(() => import("./components/EventGroups"), "EventGroups");
const EventHeadcount = lazyScreen(() => import("./components/EventHeadcount"), "EventHeadcount");
const EventRides = lazyScreen(() => import("./components/EventRides"), "EventRides");
const EventFees = lazyScreen(() => import("./components/EventFees"), "EventFees");
const EventQuestions = lazyScreen(() => import("./components/EventQuestions"), "EventQuestions");
const EventExpenses = lazyScreen(() => import("./components/EventExpenses"), "EventExpenses");
const EventRooms = lazyScreen(() => import("./components/EventRooms"), "EventRooms");
const EventHome = lazyScreen(() => import("./components/EventHome"), "EventHome");
const EventRetrospective = lazyScreen(() => import("./components/EventRetrospective"), "EventRetrospective");
const EventSurvey = lazyScreen(() => import("./components/EventSurvey"), "EventSurvey");
const EventReport = lazyScreen(() => import("./components/EventReport"), "EventReport");
const EventSchedule = lazyScreen(() => import("./components/EventSchedule"), "EventSchedule");
const EventScheduleItem = lazyScreen(() => import("./components/EventScheduleItem"), "EventScheduleItem");
const EventScheduleItemPanel = lazyScreen(() => import("./components/EventScheduleItem"), "EventScheduleItemPanel");
const CueSheet = lazyScreen(() => import("./components/CueSheet"), "CueSheet");
const ScheduleChoices = lazyScreen(() => import("./components/ScheduleChoices"), "ScheduleChoicesScreen");
const SchedulePaste = lazyScreen(() => import("./components/SchedulePaste"), "SchedulePaste");
const EventSettings = lazyScreen(() => import("./components/EventSettings"), "EventSettings");
const EventList = lazyScreen(() => import("./components/EventList"), "EventList");
const EventApplication = lazyScreen(() => import("./components/EventApplication"), "EventApplication");
const EventApplicationPanel = lazyScreen(() => import("./components/EventApplication"), "EventApplicationPanel");
const EventApplicationEdit = lazyScreen(() => import("./components/EventApplicationEdit"), "EventApplicationEdit");
const EventParticipantAdd = lazyScreen(() => import("./components/EventParticipantAdd"), "EventParticipantAdd");
const EventApplicationSummary = lazyScreen(() => import("./components/EventApplicationSummary"), "EventApplicationSummary");
const EventFeaturesPage = lazyScreen(() => import("./components/EventFeaturesPage"), "EventFeaturesPage");
const EventOperators = lazyScreen(() => import("./components/EventOperators"), "EventOperators");
const EventParticipation = lazyScreen(() => import("./components/EventParticipation"), "EventParticipation");
const EventRegistrationSetup = lazyScreen(() => import("./components/EventRegistrationSetup"), "EventRegistrationSetup");
const EventTasks = lazyScreen(() => import("./components/EventTasks"), "EventTasks");
const TaskDetail = lazyScreen(() => import("./components/TaskDetail"), "TaskDetail");
const ParticipantEnter = lazyScreen(() => import("./components/ParticipantEnter"), "ParticipantEnter");
const ParticipantResume = lazyScreen(() => import("./components/participant/ParticipantResume"), "ParticipantResume");
const PublicApply = lazyScreen(() => import("./components/PublicApply"), "PublicApply");
const EntryRedirect = lazyScreen(() => import("./components/EntryRedirect"), "EntryRedirect");
const SpaceLeave = lazyScreen(() => import("./components/SpaceLeave"), "SpaceLeave");
const SpaceMembers = lazyScreen(() => import("./components/SpaceMembers"), "SpaceMembers");
const SpacePlanPage = lazyScreen(() => import("./components/SpacePlan"), "SpacePlanPage");
const SpaceSettings = lazyScreen(() => import("./components/SpaceSettings"), "SpaceSettings");
const MenuPending = lazyScreen(() => import("./components/MenuPending"), "MenuPending");
const EventNotices = lazyScreen(() => import("./components/notices/EventNotices"), "EventNotices");
const NoticeDetail = lazyScreen(() => import("./components/notices/NoticeDetail"), "NoticeDetail");
const NoticeEditor = lazyScreen(() => import("./components/notices/NoticeEditor"), "NoticeEditor");

const InvitationAccept = lazyScreen(() => import("./components/InvitationAccept"), "InvitationAccept");
const PublicInviteOnly = lazyScreen(() => import("./components/PublicInviteOnly"), "PublicInviteOnly");
const PublicLogin = lazyScreen(() => import("./components/PublicLogin"), "PublicLogin");
const PublicHistory = lazyScreen(() => import("./components/PublicHistory"), "PublicHistory");
const PublicPrivacy = lazyScreen(() => import("./components/PublicPrivacy"), "PublicPrivacy");
const PublicTerms = lazyScreen(() => import("./components/PublicTerms"), "PublicTerms");
const PublicSignup = lazyScreen(() => import("./components/PublicSignup"), "PublicSignup");
const PublicFindOrganization = lazyScreen(() => import("./components/PublicFindOrganization"), "PublicFindOrganization");
const PublicJoinPending = lazyScreen(() => import("./components/PublicJoinPending"), "PublicJoinPending");
const PublicForgotPassword = lazyScreen(() => import("./components/PublicForgotPassword"), "PublicForgotPassword");
const PublicRegisterOrganization = lazyScreen(() => import("./components/PublicRegisterOrganization"), "PublicRegisterOrganization");
const PublicResetPassword = lazyScreen(() => import("./components/PublicResetPassword"), "PublicResetPassword");
const PublicVerifyEmail = lazyScreen(() => import("./components/PublicVerifyEmail"), "PublicVerifyEmail");
const Watch = lazyScreen(() => import("./components/Watch"), "Watch");
const LoginDone = lazyScreen(() => import("./components/LoginDone"), "LoginDone");

// Unit tests render and click, then read the screen at once: there every screen has arrived before
// the first render, as it had before #1170. A production build drops this line.
if (import.meta.env.MODE === "test") await preloadAllScreens();

/**
 * 참가 현황 and one application under it (#1279). On a desktop an application opened from the list (or by its
 * address) is a 옆 창 over the list, which stays mounted with its filters and scroll. On a phone, or opened
 * from another screen (현장 운영, 기록, 알림), it is the full screen with its back arrow.
 */
function ParticipantsRoute() {
  const { eventId = "", applicationId } = useParams();
  const location = useLocation();
  const wide = useWideField();
  const fromList = applicantBack(location.state, eventId) === `/events/${eventId}/participants`;
  if (applicationId && !(wide && fromList)) return <EventApplication />;
  return (
    <>
      <EventParticipation />
      {applicationId ? <EventApplicationPanel /> : null}
    </>
  );
}
ParticipantsRoute.preload = () => Promise.all([EventParticipation.preload(), EventApplication.preload()]);

/** 일정표 and one item under it (#1279): the editor is a 옆 창 over the timetable on a desktop, a full screen on a phone. */
function ScheduleRoute() {
  const { itemId } = useParams();
  const wide = useWideField();
  if (itemId && !wide) return <EventScheduleItem />;
  return (
    <>
      <EventSchedule />
      {itemId ? <EventScheduleItemPanel /> : null}
    </>
  );
}
ScheduleRoute.preload = () => Promise.all([EventSchedule.preload(), EventScheduleItem.preload()]);

function Home() {
  // Someone still signed in opens the event list, not the landing.
  const checking = useSignedInRedirect("/events");
  return (
    // The landing alone is dark (#1191); every other screen keeps the light theme.
    <div className="public-home-page" data-theme="dark">
      {checking ? null : (
        <>
          <PublicHeader login={false} participantEntry />
          <PublicHome />
        </>
      )}
    </div>
  );
}

function NotFound() {
  return (
    <>
      <PublicHeader />
      <main className="not-found">
        <p className="not-found__text">페이지를 찾을 수 없어요.</p>
        <ButtonLink variant="secondary" to="/">
          처음으로
        </ButtonLink>
      </main>
    </>
  );
}

/**
 * The app owner's overview (#1390). The server decides by account and address; signed out, another account
 * and a wrong address all see the page of an address that does not exist, and the screen's code is not fetched.
 */
function WatchRoute() {
  const { key = "" } = useParams();
  const watch = useQuery({ queryKey: queryKeys.watch(key), queryFn: ({ signal }) => getWatch(key, signal), refetchInterval: 60_000 });
  if (isApiError(watch.error) && watch.error.status >= 400 && watch.error.status < 500) return <NotFound />;
  if (watch.data) return <Watch view={watch.data} watchKey={key} />;
  if (watch.isPending) return null;
  return (
    <main>
      <p>불러오지 못했어요.</p>
      <RetryButton onClick={() => reloadQuery(watch)}>다시 시도</RetryButton>
    </main>
  );
}

/* While a screen's code arrives each group shows the loading screen it already shows for its data. */
const reload = () => window.location.reload();
const operatorScreens = (
  <ScreenOutlet
    loading={<OperatorStatus busy message="불러오는 중이에요." />}
    failed={<OperatorStatus message="불러오지 못했어요." action={<RetryButton onClick={reload}>다시 시도</RetryButton>} />}
  />
);
function participantScreens(title: string) {
  return (
    <ScreenOutlet
      loading={
        <ParticipantFrame title={title}>
          <p className="participant-gate__body">불러오는 중이에요.</p>
        </ParticipantFrame>
      }
      failed={
        <ParticipantFrame title={title}>
          <p className="participant-gate__body">불러오지 못했어요.</p>
          <RetryButton onClick={reload}>다시 시도</RetryButton>
        </ParticipantFrame>
      }
    />
  );
}

const publicScreens = (
  <ScreenOutlet
    loading={null}
    failed={
      <>
        <PublicHeader />
        <main>
          <p>불러오지 못했어요.</p>
          <RetryButton onClick={reload}>다시 시도</RetryButton>
        </main>
      </>
    }
  />
);

export function App() {
  const [queryClient] = useState(() => createQueryClient());
  const prototypes = prototypeScreensEnabled();
  const routes = useMemo(() => appRoutes(prototypes), [prototypes]);

  return (
    <QueryClientProvider client={queryClient}>
      <GlassFilter />
      <MockBanner />
      <AppRoutes routes={routes} />
      <PullToRefresh />
    </QueryClientProvider>
  );
}

function AppRoutes({ routes }: { routes: RouteObject[] }) {
  const location = useLocation();
  // The address's screen starts downloading now, not after 운영자 확인 (RequireOperator) has answered.
  useEffect(() => preloadScreens(routes, location.pathname), [routes, location.pathname]);
  useEffect(() => preloadOnPointer(routes), [routes]);
  return useRoutes(routes, location);
}

function preloadScreens(routes: RouteObject[], pathname: string) {
  for (const match of matchRoutes(routes, pathname) ?? []) {
    const screen = (match.route.element as ReactElement | undefined)?.type as Partial<LazyScreen> | undefined;
    screen?.preload?.().catch(() => undefined);
  }
}

/** A link under the pointer or keyboard focus fetches its screen before the click. */
function preloadOnPointer(routes: RouteObject[]) {
  const preload = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return;
    preloadScreens(routes, link.pathname);
  };
  document.addEventListener("pointerover", preload, { passive: true });
  document.addEventListener("focusin", preload);
  return () => {
    document.removeEventListener("pointerover", preload);
    document.removeEventListener("focusin", preload);
  };
}

function appRoutes(prototypes: boolean): RouteObject[] {
  const inviteOnly = <Navigate to="/find-organization" replace />;
  return createRoutesFromChildren(
    <>
      <Route path="/" element={<Home />} />
      <Route element={publicScreens}>
        <Route path="/login" element={<PublicLogin />} />
        <Route path="/login/done" element={<LoginDone />} />
        <Route path="/x/:key" element={<WatchRoute />} />
        <Route path="/privacy" element={<PublicPrivacy />} />
        <Route path="/terms" element={<PublicTerms />} />
        <Route path="/history" element={<PublicHistory />} />
        {/* 랜딩·로그인과 같은 다크 (#1279). */}
        <Route element={<PublicDarkPage />}>
          <Route path="/signup" element={<PublicSignup />} />
          <Route path="/verify-email" element={<PublicVerifyEmail />} />
          <Route path="/forgot-password" element={<PublicForgotPassword />} />
        </Route>
        <Route path="/find-organization" element={prototypes ? <PublicFindOrganization /> : <PublicInviteOnly />} />
        <Route path="/join-pending" element={prototypes ? <PublicJoinPending /> : inviteOnly} />
        {/* DEC-097 (#584): real in every build; only its sample duplicate hint is a prototype. */}
        <Route path="/register-organization" element={<PublicRegisterOrganization />} />
        <Route path="/reset-password" element={<PublicResetPassword />} />
        <Route path="/operator/invitations" element={<InvitationAccept />} />
      </Route>
      <Route element={<RequireOperator hall />}>
        <Route element={operatorScreens}>
          <Route path="/events/:eventId/schedule/:itemId/screen" element={<HallScreenPage />} />
        </Route>
      </Route>
      <Route element={<RequireOperator />}>
        <Route element={operatorScreens}>
          <Route path="/events" element={<EventList />} />
          <Route path="/organization" element={<SpaceSettings />} />
          <Route path="/organization/members" element={<SpaceMembers />} />
          <Route path="/organization/plan" element={<SpacePlanPage />} />
          {/* 멤버 and 설정 became tabs of 조직 (#625); saved addresses still open them. */}
          <Route path="/members" element={<Navigate to="/organization/members" replace />} />
          <Route path="/settings" element={<Navigate to="/organization" replace />} />
          <Route path="/notifications" element={<OrgNotifications />} />
          <Route path="/ai-usage" element={<AiUsage />} />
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
          {/* 접수 연습 (DEC-192): pretend participants, nothing saved. */}
          <Route path="/events/:eventId/field/practice" element={<EventFieldPractice />} />
          <Route path="/events/:eventId/meals" element={<EventMeals />} />
          <Route path="/events/:eventId/print" element={<EventPrint />} />
          <Route path="/events/:eventId/notifications" element={<EventNotifications />} />
          <Route path="/events/:eventId/history" element={<EventHistory />} />
          <Route path="/events/:eventId/groups" element={<EventGroups />} />
          <Route path="/events/:eventId/rooms" element={<EventRooms />} />
          <Route path="/events/:eventId/rides" element={<EventRides />} />
          <Route path="/events/:eventId/rides/:rideId/headcount" element={<EventHeadcount />} />
          <Route path="/events/:eventId/fees" element={<EventFees />} />
          <Route path="/events/:eventId/questions" element={<EventQuestions />} />
          <Route path="/events/:eventId/expenses" element={<EventExpenses />} />
          <Route path="/events/:eventId/schedule/:itemId?" element={<ScheduleRoute />} />
          <Route path="/events/:eventId/schedule/:itemId/cues" element={<CueSheet />} />
          <Route path="/events/:eventId/schedule/:itemId/screen/design" element={<HallScreenDesign />} />
          {/* 디자인의 "열기": 집회가 아직 없어도 큰 화면을 꾸민다 (DEC-190). */}
          <Route path="/events/:eventId/screen/design" element={<HallScreenDesign />} />
          <Route path="/events/:eventId/schedule/:itemId/choices" element={<ScheduleChoices />} />
          <Route path="/events/:eventId/schedule/paste" element={<SchedulePaste />} />
          <Route path="/events/:eventId/end" element={<EventEnd />} />
          <Route path="/events/:eventId/reopen" element={<EventReopen />} />
          <Route path="/events/:eventId/privacy" element={<EventPrivacyCleanup />} />
          <Route path="/events/:eventId/retrospective" element={<EventRetrospective />} />
          <Route path="/events/:eventId/survey" element={<EventSurvey />} />
          <Route path="/events/:eventId/report" element={<EventReport />} />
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
          <Route path="/events/:eventId/design" element={<EventDesignPage />} />
          <Route path="/events/:eventId/participants/name-tags" element={<EventNameTags />} />
          <Route path="/events/:eventId/participants/:applicationId/edit" element={<EventApplicationEdit />} />
          <Route path="/events/:eventId/participants/:applicationId?" element={<ParticipantsRoute />} />
          <Route path="/events/:eventId" element={<EventHome />} />
        
        </Route>
      </Route>
      <Route element={participantScreens("들어가는 중이에요")}>
        <Route path="/e/:code" element={<EntryRedirect />} />
        {/* B6 (#549): the home-screen start address opens the event this phone opened last. */}
        <Route path="/participate" element={<ParticipantResume />} />
        <Route path="/participate/:eventId/*" element={<ParticipantEnter />} />
      </Route>
      <Route element={participantScreens("참가 신청")}>
        <Route path="/apply/:eventId/:formId" element={<PublicApply />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </>,
  );
}
