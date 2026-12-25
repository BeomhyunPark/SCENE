import { useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { enabledFeatures } from "../api/eventFeatures";
import { getEvent, listOperatedEvents, OPERATED_PAGE_SIZE } from "../api/events";
import { getSpaceName, setSpaceName } from "../api/ownName";
import { queryKeys } from "../api/queryKeys";
import { getMe, signOutOtherDevices } from "../api/session";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { setOperatorTheme, useOperatorTheme } from "../operatorTheme";
import { AccountDeleteDialog } from "./AccountDeleteDialog";
import { EditableName } from "./EditableName";
import { NotificationSettings } from "./NotificationSettings";
import { Select } from "./Select";
import { Switch } from "./Switch";
import { useDialogFocus } from "./useDialogFocus";
import { useLeaveAccount } from "./useLeaveAccount";
import { useOperatorPush } from "./useOperatorPush";
import "./SettingsDialog.css";

/**
 * 설정 (#1461, DEC-165): everything one operator sets for themselves, in one window over the page they
 * are on. What an event or an organization shares stays on 행사 설정 and 조직. `eventId` is the event
 * the operator is in; its notification kinds show first.
 */
export function SettingsDialog({ eventId, onClose }: { eventId?: string; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const leave = useLeaveAccount();
  if (deleting) return <AccountDeleteDialog onClose={() => setDeleting(false)} onDeleted={() => leave(false)} />;
  return <SettingsWindow eventId={eventId} onClose={onClose} onDelete={() => setDeleting(true)} />;
}

function SettingsWindow({ eventId, onClose, onDelete }: { eventId?: string; onClose: () => void; onDelete: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { space } = useCurrentSpace();
  useDialogFocus(panelRef, onClose);

  return (
    <div className="settings">
      <div ref={panelRef} className="settings__panel" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="settings__head">
          <h2 id={titleId} className="settings__title">
            설정
          </h2>
          <button type="button" className="settings__close scene-press scene-press--quiet" aria-label="닫기" onClick={onClose}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="settings__body">
          <AccountGroup spaceId={space?.spaceId} />
          <ThemeGroup />
          <PushGroup />
          <EventNotificationGroup eventId={eventId} />
          {space ? (
            <Group title="AI">
              <button
                type="button"
                className="settings__row scene-press scene-press--row scene-press--inset"
                onClick={() => {
                  onClose();
                  void navigate("/ai-usage", { state: { from: `${pathname}${search}` } });
                }}
              >
                AI 사용 내역
                <svg className="settings__chevron" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
                  <path d="M7.5 5l5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </Group>
          ) : null}
          <Group title="로그인">
            <SignOutOthersRow />
            <button type="button" className="settings__row settings__row--danger scene-press scene-press--row scene-press--inset" onClick={onDelete}>
              계정 삭제
            </button>
          </Group>
        </div>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="settings__group" aria-labelledby={id}>
      <h3 id={id} className="settings__group-title">
        {title}
      </h3>
      <div className="settings__card">{children}</div>
    </section>
  );
}

/** The name others see in this organization: the one set here, else the Google name. */
function AccountGroup({ spaceId }: { spaceId?: string }) {
  const queryClient = useQueryClient();
  const account = useQuery({ queryKey: queryKeys.me, queryFn: getMe }).data;
  const ownName = useQuery({
    queryKey: ["operator", "spaces", spaceId, "name"],
    queryFn: () => getSpaceName(spaceId ?? ""),
    enabled: Boolean(spaceId),
  });
  if (!account) return null;

  /** The name shows everywhere names show, so every loaded screen reads again. */
  async function saveName(name: string) {
    if (!spaceId) return;
    await setSpaceName(spaceId, name);
    void queryClient.invalidateQueries();
  }

  return (
    <Group title="계정">
      <div className="settings__row">
        <span className="settings__label">이름</span>
        {spaceId ? (
          <EditableName className="settings__name" name={ownName.data?.displayName ?? account.displayName} label="이름" onSave={saveName} />
        ) : (
          <span className="settings__value">{account.displayName}</span>
        )}
      </div>
      {account.email ? (
        <div className="settings__row">
          <span className="settings__label">이메일</span>
          <span className="settings__value">{account.email}</span>
        </div>
      ) : null}
    </Group>
  );
}

/** #1192: this browser's light/dark choice for the operator screens. */
function ThemeGroup() {
  const theme = useOperatorTheme();
  const id = useId();
  return (
    <Group title="화면">
      <div className="settings__row">
        <span id={id}>다크 모드</span>
        <Switch aria-labelledby={id} checked={theme === "dark"} onChange={(on) => setOperatorTheme(on ? "dark" : "light")} />
      </div>
    </Group>
  );
}

function PushGroup() {
  const push = useOperatorPush();
  const id = useId();
  if (!push) return null;
  return (
    <Group title="알림">
      <div className="settings__row">
        <span className="settings__text">
          <span id={id}>이 기기에서 알림 받기</span>
          {push.note ? (
            <span className="settings__note" role="status">
              {push.note}
            </span>
          ) : null}
        </span>
        <Switch aria-labelledby={id} checked={push.on} pending={push.pending} disabled={push.blocked} onChange={(on) => void push.change(on)} />
      </div>
    </Group>
  );
}

/** 행사별 알림 (#1212): the kinds are kept per event, so one event is picked and its switches show below. */
function EventNotificationGroup({ eventId }: { eventId?: string }) {
  const id = useId();
  const [picked, setPicked] = useState(eventId);
  const operated = useQuery({
    queryKey: queryKeys.operatedEvents(0),
    queryFn: ({ signal }) => listOperatedEvents({ page: 0, size: OPERATED_PAGE_SIZE }, signal),
  });
  const listed = operated.data?.items ?? [];
  const current = picked ?? listed[0]?.eventId;
  const event = useQuery({ queryKey: queryKeys.event(current ?? ""), queryFn: () => getEvent(current ?? ""), enabled: Boolean(current) });
  // The open event may be past the first page of the list.
  const options = listed.map((item) => ({ value: item.eventId, label: item.name }));
  if (current && event.data && !listed.some((item) => item.eventId === current)) options.unshift({ value: current, label: event.data.name });
  if (!current) return null;
  return (
    <section className="settings__group" aria-labelledby={id}>
      <div className="settings__group-head">
        <h3 id={id} className="settings__group-title">
          행사별 알림
        </h3>
        <Select aria-label="행사" className="settings__event" value={current} options={options} onChange={setPicked} />
      </div>
      <NotificationSettings key={current} eventId={current} features={event.data ? enabledFeatures(event.data) : undefined} />
    </section>
  );
}

/**
 * 다른 기기 모두 로그아웃 (DEC-161): for when a 새 기기 로그인 alert was not the operator. Every other
 * browser is signed out at once; this one stays. The row says how it went.
 */
function SignOutOthersRow() {
  const signingOut = useMutation({ mutationFn: signOutOtherDevices, retry: false });
  const note = signingOut.isSuccess ? "끝났어요" : signingOut.isError ? "하지 못했어요" : null;
  return (
    <button
      type="button"
      aria-busy={signingOut.isPending || undefined}
      className="settings__row scene-press scene-press--row scene-press--inset"
      disabled={signingOut.isPending || signingOut.isSuccess}
      onClick={() => signingOut.mutate()}
    >
      다른 기기 모두 로그아웃
      {note ? (
        <span className="settings__note" role="status">
          {note}
        </span>
      ) : null}
    </button>
  );
}
