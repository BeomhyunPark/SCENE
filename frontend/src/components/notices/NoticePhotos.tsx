import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NOTICE_PHOTOS_MAX, type NoticePhotoInput } from "../../api/notices";
import { Button } from "../Button";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "../Icon";
import { shrink } from "../receiptQueue";
import { useDialogFocus } from "../useDialogFocus";
import "./NoticePhotos.css";

/** 사진 on the editor (DEC-185): up to five, shrunk on the device before they go with the notice. */
export function NoticePhotoField({
  value,
  disabled,
  onChange,
}: {
  value: NoticePhotoInput[];
  disabled: boolean;
  onChange: (photos: NoticePhotoInput[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  async function add(files: File[]) {
    const room = NOTICE_PHOTOS_MAX - value.length;
    setNote(files.length > room ? `사진은 ${NOTICE_PHOTOS_MAX}장까지예요.` : null);
    setReading(true);
    const added: NoticePhotoInput[] = [];
    for (const file of files.slice(0, room)) {
      const data = await shrink(file);
      if (data) added.push({ data, url: `data:image/jpeg;base64,${data}` });
      else setNote("읽을 수 없는 사진이에요.");
    }
    setReading(false);
    if (added.length > 0) onChange([...value, ...added]);
  }

  return (
    <div className="notice-form__field" role="group" aria-labelledby="notice-photos-label">
      <span id="notice-photos-label" className="notice-photos__label">
        사진
      </span>
      {value.length > 0 ? (
        <ul className="notice-photos__thumbs">
          {value.map((photo, index) => (
            <li key={photo.url} className="notice-photos__thumb">
              <button
                type="button"
                className="notice-photos__thumb-open scene-press"
                aria-label={`사진 ${index + 1} 크게 보기`}
                onClick={() => setOpen(index)}
              >
                <img data-photo src={photo.url} alt="" />
              </button>
              <button
                type="button"
                className="notice-photos__thumb-remove scene-press"
                aria-label={`사진 ${index + 1} 빼기`}
                disabled={disabled}
                onClick={() => {
                  setNote(null);
                  onChange(value.filter((one) => one !== photo));
                }}
              >
                <CloseIcon size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={fileInput}
        className="notice-photos__file"
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) void add(files);
        }}
      />
      {value.length < NOTICE_PHOTOS_MAX ? (
        <Button
          type="button"
          variant="secondary"
          size={40}
          className="notice-photos__add"
          loading={reading}
          disabled={disabled || reading}
          onClick={() => fileInput.current?.click()}
        >
          사진 넣기
        </Button>
      ) : null}
      {note ? (
        <p className="notice-form__error" role="alert">
          {note}
        </p>
      ) : null}
      {open !== null ? <PhotoViewer urls={value.map((photo) => photo.url)} start={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/**
 * The photos under a notice's text; a tap opens them large. Readers get them one below another at full width,
 * the operator's detail small (`compact`), so the sent message and buttons under them stay in sight.
 */
export function NoticePhotos({ urls, compact = false }: { urls: string[]; compact?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (urls.length === 0) return null;
  return (
    <div className={`notice-photos${compact ? " notice-photos--compact" : ""}`}>
      {urls.map((url, index) => (
        <button
          key={url}
          type="button"
          className="notice-photos__photo scene-press"
          aria-label={`사진 ${index + 1} 크게 보기`}
          onClick={() => setOpen(index)}
        >
          <img data-photo src={url} alt="" />
        </button>
      ))}
      {open !== null ? <PhotoViewer urls={urls} start={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function PhotoViewer({ urls, start, onClose }: { urls: string[]; start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(start);
  useDialogFocus(dialog, onClose);
  const go = (to: number) => strip.current?.scrollTo({ left: to * strip.current.clientWidth, behavior: "smooth" });
  return createPortal(
    <div ref={dialog} className="photo-viewer" role="dialog" aria-modal="true" aria-label="사진" tabIndex={-1}>
      <div
        ref={(node) => {
          if (node && !strip.current) node.scrollLeft = start * node.clientWidth;
          strip.current = node;
        }}
        className="photo-viewer__strip"
        onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}
      >
        {urls.map((url, at) => (
          <div key={url} className="photo-viewer__page">
            <img data-photo src={url} alt={`사진 ${at + 1}`} />
          </div>
        ))}
      </div>
      <div className="photo-viewer__bar">
        <span>{urls.length > 1 ? `${index + 1} / ${urls.length}` : ""}</span>
        <button type="button" className="photo-viewer__button" aria-label="닫기" onClick={onClose}>
          <CloseIcon size={20} />
        </button>
      </div>
      {index > 0 ? (
        <button type="button" className="photo-viewer__button photo-viewer__side" aria-label="이전 사진" onClick={() => go(index - 1)}>
          <ChevronLeftIcon size={20} />
        </button>
      ) : null}
      {index < urls.length - 1 ? (
        <button
          type="button"
          className="photo-viewer__button photo-viewer__side photo-viewer__side--next"
          aria-label="다음 사진"
          onClick={() => go(index + 1)}
        >
          <ChevronRightIcon size={20} />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}
