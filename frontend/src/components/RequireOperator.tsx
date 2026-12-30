import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "react-router";
import { isApiError } from "../api/errors";
import { reloadQuery } from "../api/queryClient";
import { dropKeptChats } from "../api/keptSheetChat";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { clearSignedIn, markSignedIn } from "../api/signedInHint";
import { useApplyOperatorTheme } from "../operatorTheme";
import { addOperatorManifest } from "../pwa/operatorPwa";
import { OperatorIdleGate } from "./OperatorIdleGate";
import { OperatorShell } from "./OperatorShell";
import { loadingTitle } from "./operatorMenu";
import "./OperatorStatus.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

/**
 * `hall`: 집회장 큰 화면 (DEC-186). It hangs on the wall for hours with nobody touching it and shows nothing private,
 * so the hour's lock does not cover it, and a sign-in that ended does not take it off the wall once it is up.
 */
export function RequireOperator({ hall = false }: { hall?: boolean }) {
  const location = useLocation();
  const me = useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
  });

  // #1192: the operator's light/dark choice covers every screen under this guard, loading ones included.
  useApplyOperatorTheme();
  const signedIn = me.isSuccess;
  // #986: only a signed-in operator screen offers the PC install.
  useEffect(() => (signedIn ? addOperatorManifest() : undefined), [signedIn]);
  const signedOut = isApiError(me.error) && me.error.status === 401;
  // The landing and /login send a browser with this mark straight in.
  useEffect(() => {
    if (signedIn) markSignedIn();
    else if (signedOut) clearSignedIn();
  }, [signedIn, signedOut]);
  // DEC-162: AI conversations another operator left on this device, or old ones, go.
  const userId = me.data?.userId;
  useEffect(() => {
    if (userId) dropKeptChats(userId);
  }, [userId]);

  if (me.isPending) {
    return <OperatorStatus busy message="불러오는 중이에요." />;
  }
  if (signedOut && !(hall && me.data)) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  // #1024: a failed background refetch keeps the screen (and its unsaved state) while data is held.
  if (me.isError && !me.data) {
    return (
      <OperatorStatus
        message="불러오지 못했어요."
        action={
          <RetryButton onClick={() => reloadQuery(me)}>
            다시 시도
          </RetryButton>
        }
      />
    );
  }
  if (hall) return <Outlet />;
  return (
    <OperatorIdleGate>
      <Outlet />
    </OperatorIdleGate>
  );
}

export function OperatorStatus({
  title,
  message,
  busy,
  leading,
  action,
  spaceName,
}: {
  /** Defaults to the address's organization menu label, or blank (#524). */
  title?: string;
  message: string;
  busy?: boolean;
  /** 머리 제목 왼쪽의 `BackLink` (#559). */
  leading?: ReactNode;
  action?: ReactNode;
  spaceName?: string;
}) {
  const location = useLocation();
  return (
    <OperatorShell title={title ?? loadingTitle(location.pathname)} spaceName={spaceName} leading={leading}>
      <div className="operator-status">
        <p role="status" aria-busy={busy || undefined}>
          {sentenceLines(message)}
        </p>
        {action}
      </div>
    </OperatorShell>
  );
}
