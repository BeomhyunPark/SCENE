import { useState, type FormEvent } from "react";
import { ROOM_CAPACITY_MAX, ROOM_LOCATION_MAX, ROOM_NAME_MAX, type Room, type RoomFields } from "../api/rooms";
import { Button } from "./Button";
import { nextRoomName, numberedRoomNames, type GenderOption } from "./roomBoardView";
import { Select } from "./Select";

export function RoomForm({
  idPrefix,
  label,
  initial,
  genderOptions,
  busy,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  idPrefix: string;
  label: string;
  initial: Room | null;
  genderOptions: GenderOption[];
  busy: boolean;
  submitLabel: string;
  onSubmit: (fields: RoomFields) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [locationNote, setLocationNote] = useState(initial?.locationNote ?? "");
  const [capacity, setCapacity] = useState(initial?.capacity !== null && initial?.capacity !== undefined ? String(initial.capacity) : "");
  const [gender, setGender] = useState(initial?.gender?.optionId ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const fields = readRoomFields(name, locationNote, capacity, gender);
    if (typeof fields === "string") {
      setError(fields);
      return;
    }
    setError(null);
    void onSubmit(fields).then((ok) => {
      if (ok && !initial?.roomId) setName("");
    });
  }

  return (
    <form className="event-rooms__form" onSubmit={submit} aria-label={label}>
      <label className="event-groups__field">
        <span className="event-groups__field-label">방 이름</span>
        <input
          id={`${idPrefix}-name`}
          className="event-groups__input"
          value={name}
          maxLength={ROOM_NAME_MAX}
          required
          autoFocus={Boolean(initial?.roomId)}
          onChange={(change) => setName(change.target.value)}
          onKeyDown={(key) => {
            if (key.key === "Escape") onCancel?.();
          }}
        />
      </label>
      <label className="event-groups__field event-rooms__field--narrow">
        <span className="event-groups__field-label">정원</span>
        <input
          className="event-groups__input"
          inputMode="numeric"
          value={capacity}
          placeholder="없음"
          onChange={(change) => setCapacity(change.target.value)}
        />
      </label>
      <label className="event-groups__field">
        <span className="event-groups__field-label">성별 구분</span>
        <Select
          className="event-groups__select"
          value={gender}
          options={[{ value: "", label: "구분 없음" }, ...genderOptions.map((option) => ({ value: option.value, label: option.label }))]}
          onChange={setGender}
        />
      </label>
      <label className="event-groups__field event-rooms__field--wide">
        <span className="event-groups__field-label">위치 메모 (참가자에게 보여요)</span>
        <input
          className="event-groups__input"
          value={locationNote}
          maxLength={ROOM_LOCATION_MAX}
          placeholder="예: 본관 3층 계단 옆"
          onChange={(change) => setLocationNote(change.target.value)}
        />
      </label>
      <div className="event-rooms__form-actions">
        <Button type="submit" variant="primary" size={32} disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="tertiary" size={32} onClick={onCancel}>
            취소
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="event-rooms__form-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function AddRooms({
  rooms,
  genderOptions,
  busy,
  onCreate,
  onCreateMany,
  onClose,
}: {
  rooms: Room[];
  genderOptions: GenderOption[];
  busy: boolean;
  onCreate: (fields: RoomFields) => Promise<boolean>;
  onCreateMany: (names: string[], fields: Omit<RoomFields, "name">) => Promise<boolean>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"one" | "many">("one");
  const [prefix, setPrefix] = useState("");
  const [from, setFrom] = useState("301");
  const [to, setTo] = useState("310");
  const [suffix, setSuffix] = useState("호");
  const [capacity, setCapacity] = useState("6");
  const [gender, setGender] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const names = numberedRoomNames(prefix, Number(from), Number(to), suffix);

  function submitMany(event: FormEvent) {
    event.preventDefault();
    if (names.length === 0) {
      setError("번호는 0 이상으로, 끝 번호는 시작 번호 이상으로 적어 주세요. 한 번에 100개까지 만들 수 있어요.");
      return;
    }
    if (names.some((name) => [...name].length > ROOM_NAME_MAX)) {
      setError(`방 이름은 ${ROOM_NAME_MAX}자까지예요.`);
      return;
    }
    const fields = readRoomFields(names[0], locationNote, capacity, gender);
    if (typeof fields === "string") {
      setError(fields);
      return;
    }
    setError(null);
    const { name: _unused, ...rest } = fields;
    void _unused;
    void onCreateMany(names, rest);
  }

  return (
    <div className="event-rooms__add" role="group" aria-label="방 추가">
      <div className="event-rooms__add-tabs" role="radiogroup" aria-label="추가 방식">
        <label>
          <input type="radio" name="rooms-add-mode" checked={mode === "one"} onChange={() => setMode("one")} /> 한 개
        </label>
        <label>
          <input type="radio" name="rooms-add-mode" checked={mode === "many"} onChange={() => setMode("many")} /> 번호로 여러 개
        </label>
        <Button type="button" variant="tertiary" size={32} onClick={onClose}>
          닫기
        </Button>
      </div>
      {mode === "one" ? (
        <RoomForm
          key={rooms.length}
          idPrefix="rooms-new"
          label="방 만들기"
          initial={{ ...EMPTY_ROOM, name: nextRoomName(rooms) }}
          genderOptions={genderOptions}
          busy={busy}
          submitLabel="방 만들기"
          onSubmit={onCreate}
        />
      ) : (
        <form className="event-rooms__form" onSubmit={submitMany} aria-label="번호로 여러 방 만들기">
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">앞 글자</span>
            <input className="event-groups__input" value={prefix} placeholder="예: 본관 " onChange={(change) => setPrefix(change.target.value)} />
          </label>
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">시작 번호</span>
            <input className="event-groups__input" inputMode="numeric" value={from} onChange={(change) => setFrom(change.target.value)} />
          </label>
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">끝 번호</span>
            <input className="event-groups__input" inputMode="numeric" value={to} onChange={(change) => setTo(change.target.value)} />
          </label>
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">뒤 글자</span>
            <input className="event-groups__input" value={suffix} onChange={(change) => setSuffix(change.target.value)} />
          </label>
          <label className="event-groups__field event-rooms__field--narrow">
            <span className="event-groups__field-label">정원</span>
            <input className="event-groups__input" inputMode="numeric" value={capacity} placeholder="없음" onChange={(change) => setCapacity(change.target.value)} />
          </label>
          <label className="event-groups__field">
            <span className="event-groups__field-label">성별 구분</span>
            <Select
              className="event-groups__select"
              value={gender}
              options={[{ value: "", label: "구분 없음" }, ...genderOptions.map((option) => ({ value: option.value, label: option.label }))]}
              onChange={setGender}
            />
          </label>
          <label className="event-groups__field event-rooms__field--wide">
            <span className="event-groups__field-label">위치 메모 (참가자에게 보여요)</span>
            <input className="event-groups__input" value={locationNote} maxLength={ROOM_LOCATION_MAX} onChange={(change) => setLocationNote(change.target.value)} />
          </label>
          <div className="event-rooms__form-actions">
            <Button type="submit" variant="primary" size={32} disabled={busy || names.length === 0}>
              {names.length > 0 ? `${names[0]}~${names.at(-1)} ${names.length}개 만들기` : "만들기"}
            </Button>
          </div>
          {error ? (
            <p className="event-rooms__form-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </div>
  );
}

const EMPTY_ROOM: Room = {
  roomId: "",
  name: "",
  locationNote: null,
  capacity: null,
  gender: null,
  sortOrder: 0,
  version: 0,
  memberCount: 0,
  warnings: [],
};

function readRoomFields(name: string, locationNote: string, capacity: string, gender: string): RoomFields | string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || [...trimmed].length > ROOM_NAME_MAX) return `방 이름은 1–${ROOM_NAME_MAX}자로 써 주세요.`;
  const note = locationNote.trim();
  if ([...note].length > ROOM_LOCATION_MAX) return `위치 메모는 ${ROOM_LOCATION_MAX}자까지예요.`;
  let size: number | null = null;
  if (capacity.trim().length > 0) {
    size = Number(capacity.trim());
    if (!Number.isInteger(size) || size < 1 || size > ROOM_CAPACITY_MAX) return `정원은 1–${ROOM_CAPACITY_MAX} 사이 숫자로 써 주세요. 비워 두면 정원을 두지 않아요.`;
  }
  return { name: trimmed, locationNote: note.length > 0 ? note : null, capacity: size, genderOptionId: gender || null };
}
