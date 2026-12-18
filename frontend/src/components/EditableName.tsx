import { useRef, useState, type KeyboardEvent } from "react";
import { NAME_MAX } from "../api/ownName";
import { Button } from "./Button";
import "./EditableName.css";

/**
 * A name the signed-in operator sets for themselves. Pressing it opens a one-line field; Enter or
 * 저장 saves, Esc leaves it. A blank name is saved too and clears it (the caller says what shows
 * then). `onSave` throws when saving failed.
 */
export function EditableName({
  name,
  label,
  onSave,
  className,
}: {
  name: string;
  label: string;
  onSave: (name: string) => Promise<unknown>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function start() {
    setValue(name);
    setFailed(false);
    setEditing(true);
  }

  function stop() {
    setEditing(false);
    setFailed(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(value);
      setEditing(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // The account menu and drawers close on Esc and Tab; this field keeps them.
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      void save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      stop();
    }
  }

  if (!editing) {
    return (
      <button
        ref={triggerRef}
        type="button"
        className={`editable-name${className ? ` ${className}` : ""}`}
        aria-label={`${label}: ${name}`}
        title={name}
        onClick={start}
      >
        <span className="editable-name__text">{name}</span>
        <svg
          className="editable-name__pencil"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M10.5 2.5l3 3L5.5 13.5H2.5v-3l8-8z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    );
  }
  return (
    <span className="editable-name-form">
      <input
        className="editable-name-form__input"
        aria-label={label}
        value={value}
        maxLength={NAME_MAX}
        autoFocus
        disabled={saving}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Button
        type="button"
        variant="primary"
        size={32}
        loading={saving}
        onClick={() => void save()}
      >
        저장
      </Button>
      {failed ? (
        <span className="editable-name-form__error" role="alert">
          저장하지 못했어요.
        </span>
      ) : null}
    </span>
  );
}
