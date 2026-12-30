import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { sentenceLines } from "./sentenceLines";
import { moveToSpace } from "../api/currentSpace";
import { isApiError } from "../api/errors";
import { getSpaceName } from "../api/ownName";
import { queryKeys } from "../api/queryKeys";
import { getMe, logout } from "../api/session";
import { mayRegisterSpace } from "../api/spaces";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { useOpenSettings } from "./settingsContext";
import { useLeaveAccount } from "./useLeaveAccount";
import caretVertical from "../assets/event-nav/caret-vertical.svg";
import "./OperatorAccountMenu.css";

/**
 * The block under the operator menu (#606): the organization and the signed-in account. Pressing it
 * opens a small menu (SCENE DS Menu 37:47, like RowMenu) with the account, the operator's
 * organizations to switch between, 설정 (#1461), 다른 계정으로 로그인 and 로그아웃. `spaceName` is the
 * organization the page shows (inside an event, the event's own organization). `onNavigate` closes
 * the phone drawer after a switch.
 */
export function OperatorAccountMenu({ spaceName, onNavigate }: { spaceName?: string; onNavigate?: () => void }) {
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const spaces = useCurrentSpace();
  const account = me.data;
  const items = spaces.data?.items ?? [];
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const spaceId = spaces.space?.spaceId;
  // The name others see in this organization: the one set here, else the Google name.
  const ownName = useQuery({
    queryKey: ["operator", "spaces", spaceId, "name"],
    queryFn: () => getSpaceName(spaceId ?? ""),
    enabled: open && Boolean(spaceId),
  });
  const [failed, setFailed] = useState(false);
  const openSettings = useOpenSettings();
  const leave = useLeaveAccount();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemsIn = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    itemsIn()[0]?.focus();
    function onPointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  const signingOut = useMutation({
    mutationFn: logoutFor,
    retry: false,
    onMutate: () => setFailed(false),
    onSuccess: (_data, switching) => leave(switching),
    onError: (error, switching) => {
      // The session is already gone: same outcome as a sign-out.
      if (isApiError(error) && error.status === 401) leave(switching);
      else setFailed(true);
    },
  });

  function switchTo(spaceId: string) {
    close();
    if (spaceId === spaces.space?.spaceId) return;
    moveToSpace(queryClient, spaceId);
    navigate("/events");
    onNavigate?.();
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = itemsIn();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const move = (to: number) => {
      event.preventDefault();
      buttons[(to + buttons.length) % buttons.length]?.focus();
    };
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(buttons.length - 1);
    else if (event.key === "Escape") {
      // Keeps the phone drawer's Escape from closing the drawer too.
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") setOpen(false);
  }

  const summary = [spaceName, account?.displayName, account?.email].filter(Boolean).join("\n");
  return (
    <div className="operator-account" ref={rootRef}>
      {failed ? (
        <p className="operator-account__error" role="alert">
          {sentenceLines("로그아웃하지 못했어요. 다시 시도해 주세요.")}
        </p>
      ) : null}
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          className="operator-account__menu"
          role="menu"
          aria-label="계정과 조직"
          onKeyDown={onMenuKey}
        >
          {account ? (
            <div className="operator-account__who">
              <span className="operator-account__who-name">{ownName.data?.displayName ?? account.displayName}</span>
              {account.email ? <span className="operator-account__who-email">{account.email}</span> : null}
            </div>
          ) : null}
          {items.length > 0 ? (
            <div role="group" aria-label="조직" className="operator-account__group">
              <div className="operator-account__divider" role="separator" />
              <p className="operator-account__label" aria-hidden="true">
                조직
              </p>
              {items.map((item) => {
                const current = item.spaceId === spaces.space?.spaceId;
                return (
                  <button
                    key={item.spaceId}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    tabIndex={-1}
                    className="operator-account__item scene-press scene-press--row scene-press--inset"
                    title={item.name}
                    onClick={() => switchTo(item.spaceId)}
                  >
                    <span className="operator-account__item-name">{item.name}</span>
                    {current ? (
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                        <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </button>
                );
              })}
              {/* A member elsewhere still makes one of their own (DEC-172). */}
              {mayRegisterSpace(items) ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="operator-account__item scene-press scene-press--row scene-press--inset"
                  onClick={() => {
                    close();
                    navigate("/register-organization");
                    onNavigate?.();
                  }}
                >
                  새 교회·단체 등록
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="operator-account__divider" role="separator" />
          {/* 설정 (#1461): what this operator sets for themselves, in one window. */}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="operator-account__item scene-press scene-press--row scene-press--inset"
            onClick={() => {
              close();
              openSettings();
            }}
          >
            설정
          </button>
          <div className="operator-account__divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="operator-account__item scene-press scene-press--row scene-press--inset"
            disabled={signingOut.isPending}
            onClick={() => {
              setOpen(false);
              signingOut.mutate(true);
            }}
          >
            다른 계정으로 로그인
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="operator-account__item scene-press scene-press--row scene-press--inset"
            disabled={signingOut.isPending}
            onClick={() => {
              setOpen(false);
              signingOut.mutate(false);
            }}
          >
            로그아웃
          </button>
        </div>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        className="operator-account__trigger scene-press scene-press--quiet"
        title={summary || undefined}
        aria-label={`계정과 조직: ${summary.replaceAll("\n", ", ")}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="operator-account__main">
          <span className="operator-account__avatar" aria-hidden="true">
            {spaceName ? Array.from(spaceName)[0] : ""}
          </span>
          <span className="operator-account__text">
            <span className="operator-account__org">{spaceName ?? ""}</span>
            {account ? <span className="operator-account__account">{account.email ?? account.displayName}</span> : null}
          </span>
        </span>
        <img className="operator-account__caret" src={caretVertical} alt="" aria-hidden="true" />
      </button>
    </div>
  );
}

/** The mutation's variable says where to go afterwards; the request itself is the same. */
function logoutFor(switching: boolean): Promise<void> {
  void switching;
  return logout();
}
