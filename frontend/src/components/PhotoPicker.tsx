import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { PhotoMaskEditor } from "./PhotoMaskEditor";
import { PASTE_PHOTOS_MAX, warmTextReader } from "./schedulePastePhotos";
import type { PhotoPick } from "./usePhotoPicker";
import "./EventGroups.css";
import "./EventSchedule.css";
import "./SchedulePaste.css";

/** The chosen photos, small, and the button to choose more. One opens large to check its black boxes (#884). */
export function PhotoPicker({ pick, disabled, children }: { pick: PhotoPick; disabled: boolean; children?: ReactNode }) {
  const { word, photos, shrinking, note } = pick;
  const [editing, setEditing] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const index = photos.findIndex((photo) => photo.key === editing);
  return (
    <>
      <div className="schedule-paste__photos">
        {photos.length > 0 ? (
          <ul className="schedule-paste__thumbs" aria-label={`고른 ${word}`}>
            {photos.map((photo, at) => (
              <li key={photo.key} className="schedule-paste__thumb">
                <button
                  type="button"
                  className="schedule-paste__thumb-open scene-press"
                  aria-label={`${word} ${at + 1} 크게 보기`}
                  disabled={disabled}
                  onClick={() => setEditing(photo.key)}
                >
                  <img src={photo.url} alt={`${word} ${at + 1}`} />
                </button>
                <button
                  type="button"
                  className="schedule-paste__thumb-remove scene-press"
                  aria-label={`${word} ${at + 1} 빼기`}
                  disabled={disabled}
                  onClick={() => pick.remove(photo.key)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          ref={input}
          className="event-groups__visually-hidden"
          type="file"
          accept="image/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length > 0) void pick.choose(files);
          }}
        />
        {children}
        <Button
          type="button"
          variant="secondary"
          size={40}
          loading={shrinking}
          disabled={disabled || shrinking || photos.length >= PASTE_PHOTOS_MAX}
          onClick={() => {
            warmTextReader();
            input.current?.click();
          }}
        >
          {word} 고르기
        </Button>
        <span className="schedule-paste__hint">이름, 연락처 등 개인정보는 가리고 올려 주세요.</span>
        {note ? <span className="event-schedule__field-error">{note}</span> : null}
      </div>
      {/* Outside the dialog this may sit in, whose layout is not the editor's. */}
      {index >= 0
        ? createPortal(
            <PhotoMaskEditor
              photo={photos[index]!}
              index={index}
              word={word}
              onClose={() => setEditing(null)}
              onDone={(boxes) => {
                setEditing(null);
                void pick.saveBoxes(photos[index]!.key, boxes);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
