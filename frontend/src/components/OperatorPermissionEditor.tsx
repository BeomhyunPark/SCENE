import { withJosa } from "./josa";
import { sentenceLines } from "./sentenceLines";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { getEvent } from "../api/events";
import { getMyPermissions, replaceOperatorPermissions, type EventOperator, type PermissionBody } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { operatorRoleLabel } from "./eventFormat";
import {
  FEE_PERMISSION_GROUP,
  PERMISSION_GROUPS,
  ROLE_PERMISSION_LABEL,
  ROLE_SUMMARY,
  TEAM_OVERRIDES,
  TEAM_PERMISSION_LABEL,
  isAdjusted,
  isOn,
  sameOverrides,
  sourceLabel,
  sourceOf,
  toggled,
  type PermissionState,
} from "./operatorPermissions";
import "./OperatorPermissionEditor.css";
import { RetryButton } from "./RetryButton";
import { useSay } from "./eventWordsContext";

/** One operator's permissions for the event OWNER (DEC-079). Shared by the row summary and the dialog. */
function useOperatorPermissions(eventId: string, userId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.permissions(eventId, userId),
    queryFn: () => getMyPermissions(eventId, userId),
    enabled,
  });
}

/**
 * 권한 column of a member row (#1111): what the role can do in a word or two, and a small "· 조정됨"
 * when the person has a personal grant or revoke. How many and which ones stay in the editor.
 */
export function PermissionSummary({
  eventId,
  userId,
  role,
  team = false,
}: {
  eventId: string;
  userId: string;
  role: string;
  /** 팀 (#1273): a team STAFF, whose team overrides read as their default. */
  team?: boolean;
}) {
  const label = team
    ? TEAM_PERMISSION_LABEL
    : role in ROLE_PERMISSION_LABEL
      ? ROLE_PERMISSION_LABEL[role as keyof typeof ROLE_PERMISSION_LABEL]
      : "";
  // An OWNER has every permission and no overrides, so their row asks the server nothing.
  const permissions = useOperatorPermissions(eventId, userId, role !== "OWNER");
  const adjusted = permissions.data
    ? team
      ? !sameOverrides(permissions.data.overrides, TEAM_OVERRIDES)
      : isAdjusted(permissions.data)
    : false;
  return (
    <span className="operator-permissions__summary">
      {label}
      {adjusted ? <span className="operator-permissions__adjusted"> · 조정됨</span> : null}
    </span>
  );
}

/**
 * The event OWNER turns individual permissions on and off. Saving sends the whole override set:
 * the stored overrides with only the changed listed keys replaced. An archived event allows
 * turning off only, like the server's EVENT_ARCHIVED rule (DEC-063).
 */
export function OperatorPermissionDialog({
  eventId,
  target,
  archived,
  onClose,
  onSaved,
}: {
  eventId: string;
  target: EventOperator;
  archived: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useSay();
  const queryClient = useQueryClient();
  const permissions = useOperatorPermissions(eventId, target.userId, true);
  // 회비 keys only where the event uses 회비 (DEC-132); the event is already cached by the screen.
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) });
  const groups = event.data?.features?.includes("fees") ? [...PERMISSION_GROUPS, FEE_PERMISSION_GROUP] : PERMISSION_GROUPS;
  const [draft, setDraft] = useState<PermissionState["overrides"] | null>(null);
  const [alert, setAlert] = useState("");

  const save = useMutation({
    mutationFn: (overrides: PermissionState["overrides"]) =>
      replaceOperatorPermissions(eventId, target.userId, overrides),
    onSuccess: (saved: PermissionBody) => {
      queryClient.setQueryData(queryKeys.permissions(eventId, target.userId), saved);
      onSaved(`${target.displayName}님의 권한을 저장했어요.`);
    },
    onError: (caught) => {
      if (isApiError(caught, "EVENT_ARCHIVED")) setAlert("보관한 행사에서는 권한을 넓힐 수 없어요. 끄기만 할 수 있어요.");
      else if (isApiError(caught, "RESOURCE_NOT_FOUND")) setAlert(`${target.displayName}님은 이미 이 행사의 운영 멤버가 아니에요.`);
      else if (isApiError(caught, "FORBIDDEN") || isApiError(caught, "NOT_A_MEMBER"))
        setAlert("권한 설정은 행사 Owner만 바꿀 수 있어요.");
      else if (
        isApiError(caught, "PERMISSION_OWNER_NOT_OVERRIDABLE") ||
        isApiError(caught, "PERMISSION_OWNER_ONLY") ||
        isApiError(caught, "PERMISSION_NOT_OVERRIDABLE")
      )
        setAlert("바꿀 수 없는 권한이 들어 있어요. 화면을 새로 불러와 주세요.");
      else setAlert("저장하지 못했어요. 다시 시도해 주세요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.permissions(eventId, target.userId) });
    },
  });

  const loaded = permissions.data;
  const current: PermissionState | null = loaded
    ? { roleDefaults: loaded.roleDefaults, overrides: draft ?? loaded.overrides }
    : null;
  const changed = Boolean(loaded && current && !sameOverrides(current.overrides, loaded.overrides));
  const roleLabel = operatorRoleLabel(target.role);
  const roleSummary =
    target.role === "MANAGER" || target.role === "STAFF" ? t(ROLE_SUMMARY[target.role]) : null;

  function close() {
    if (!save.isPending) onClose();
  }

  return (
    <ConfirmDialog
      title={`${target.displayName}님의 권한`}
      onClose={close}
      scroll
      dismiss="돌아가기"
      dismissDisabled={save.isPending}
      actions={
        <>
          <DialogAction
            variant="primary"
            loading={save.isPending}
            disabled={!changed || save.isPending}
            onClick={() => current && save.mutate(current.overrides)}
          >
            저장
          </DialogAction>
        </>
      }
    >
      <p>
        {sentenceLines(`${roleLabel} 역할 기본 권한에 추가하거나 뺄 수 있어요. 저장하는 즉시 이 사람에게 적용해요.`)}
      </p>
      {roleSummary ? <p>{withJosa(roleLabel, "은/는")} 기본으로 {roleSummary}.</p> : null}
      {archived ? <p>보관한 행사에서는 권한을 끄기만 할 수 있어요.</p> : null}
      {permissions.isPending ? <p>불러오는 중이에요.</p> : null}
      {permissions.isError ? (
        <>
          <p>권한을 불러오지 못했어요.</p>
          <RetryButton onClick={() => reloadQuery(permissions)}>
            다시 시도
          </RetryButton>
        </>
      ) : null}
      {current ? (
        <div className="operator-permissions">
          {groups.map((group) => (
            <fieldset key={group.title} className="operator-permissions__group">
              <legend>{group.title}</legend>
              {group.items.map((item) => {
                const on = isOn(current, item.key);
                const source = sourceOf(current, item.key);
                const tag = sourceLabel(source);
                const id = `permission-${item.key}`;
                return (
                  <div key={item.key} className="operator-permissions__item">
                    <input
                      id={id}
                      type="checkbox"
                      checked={on}
                      disabled={save.isPending || (archived && !on)}
                      aria-describedby={`${id}-hint`}
                      onChange={(change) => {
                        setAlert("");
                        setDraft(toggled(current, item.key, change.target.checked));
                      }}
                    />
                    <label htmlFor={id} className="operator-permissions__label">
                      {t(item.label)}
                    </label>
                    {tag ? (
                      <span className={`operator-permissions__tag operator-permissions__tag--${source}`}>{tag}</span>
                    ) : null}
                    <span id={`${id}-hint`} className="operator-permissions__hint">
                      {t(item.hint)}
                    </span>
                  </div>
                );
              })}
            </fieldset>
          ))}
          <p className="operator-permissions__fixed">
            {sentenceLines("행사 보기는 항상 켜져 있어요. 행사 상태 바꾸기와 운영 멤버 관리는 행사 Owner만 해요.")}
          </p>
        </div>
      ) : null}
      {alert ? (
        <p className="event-home__error" role="alert">
          {sentenceLines(alert)}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
