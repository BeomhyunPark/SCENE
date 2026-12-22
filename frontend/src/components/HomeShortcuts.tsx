import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { enabledFeatures } from "../api/eventFeatures";
import { ridesName } from "../api/eventKinds";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { useHomeShortcuts } from "./homeShortcuts";
import { MAX_SHORTCUTS, shortcutChoices, type ShortcutKey } from "./operatorMenu";
import "./HomeShortcuts.css";

/**
 * 바로가기 (#1118): the screens this operator opens most, picked from the event menu, at the top of the
 * event home. No Venture or SCENE frame draws such a row; the chips take the outline control of QR 스캔
 * (SCENE DS Filter Trigger 33:28) so they read as ways out, not as filters.
 */
export function HomeShortcuts({ event }: { event: EventDetail }) {
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  if (!me.data) return null;
  return <ShortcutRow event={event} userId={me.data.userId} />;
}

function ShortcutRow({ event, userId }: { event: EventDetail; userId: string }) {
  const eventHref = `/events/${event.eventId}`;
  const choices = shortcutChoices({ eventName: event.name, eventHref, features: enabledFeatures(event), ridesName: ridesName(event.eventType) }, eventHref);
  const [saved, save] = useHomeShortcuts(userId);
  const [editing, setEditing] = useState(false);
  // Menu order, whatever order they were ticked in; picks the menu no longer offers drop out.
  const shown = choices.filter((choice) => saved.includes(choice.key));

  return (
    <nav className="home-shortcuts" aria-label="바로가기">
      {shown.length === 0 ? (
        <button type="button" className="home-shortcuts__add scene-press" onClick={() => setEditing(true)}>
          바로가기 추가
        </button>
      ) : (
        <>
          <ul className="home-shortcuts__list">
            {shown.map((choice) => (
              <li key={choice.key}>
                <Link className="home-shortcuts__chip scene-press" to={choice.to}>
                  <img className="home-shortcuts__icon" src={choice.icon} alt="" />
                  {choice.label}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="home-shortcuts__edit scene-press scene-press--text" onClick={() => setEditing(true)}>
            편집
          </button>
        </>
      )}
      {editing ? (
        <ShortcutPicker
          choices={choices}
          initial={shown.map((choice) => choice.key)}
          onClose={() => setEditing(false)}
          onSave={(keys) => {
            save(keys);
            setEditing(false);
          }}
        />
      ) : null}
    </nav>
  );
}

function ShortcutPicker({
  choices,
  initial,
  onClose,
  onSave,
}: {
  choices: ReturnType<typeof shortcutChoices>;
  initial: ShortcutKey[];
  onClose: () => void;
  onSave: (keys: ShortcutKey[]) => void;
}) {
  const [picked, setPicked] = useState<ShortcutKey[]>(initial);
  const full = picked.length >= MAX_SHORTCUTS;
  function toggle(key: ShortcutKey, on: boolean) {
    setPicked((current) => (on ? [...current, key] : current.filter((item) => item !== key)));
  }
  return (
    <ConfirmDialog
      title="바로가기"
      dismiss="취소"
      onClose={onClose}
      scroll
      actions={
        <DialogAction variant="primary" onClick={() => onSave(choices.map((c) => c.key).filter((key) => picked.includes(key)))}>
          저장
        </DialogAction>
      }
    >
      <p className="home-shortcuts__limit">{MAX_SHORTCUTS}개까지 고를 수 있어요.</p>
      <ul className="home-shortcuts__options">
        {choices.map((choice) => {
          const checked = picked.includes(choice.key);
          return (
            <li key={choice.key}>
              <label className="home-shortcuts__option">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && full}
                  onChange={(change) => toggle(choice.key, change.target.checked)}
                />
                <img className="home-shortcuts__icon" src={choice.icon} alt="" />
                {choice.label}
              </label>
            </li>
          );
        })}
      </ul>
    </ConfirmDialog>
  );
}
