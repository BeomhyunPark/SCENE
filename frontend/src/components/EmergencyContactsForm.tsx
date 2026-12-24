import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import {
  CONSULAR_CALL_CENTER,
  EMERGENCY_ADDRESS_MAX,
  EMERGENCY_MAX,
  EMERGENCY_NAME_MAX,
  EMERGENCY_PHONE_MAX,
  getEmergencyContacts,
  putEmergencyContacts,
  type EmergencyContact,
} from "../api/emergencyContacts";
import type { EventDetail } from "../api/events";
import { normalizeKoreanPhone } from "../api/koreanPhone";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { eventTimeZone, isLocalTime } from "./eventTimeZone";
import { CloseIcon } from "./Icon";
import "./EventInfoForm.css";
import "./EmergencyContactsForm.css";

type Row = { key: number; name: string; phone: string; address: string };

/** The kinds of line people add most; the button puts the word in the name box. */
const STARTERS = ["담당자", "숙소", "가까운 병원"] as const;

let nextKey = 0;

function rowsOf(contacts: EmergencyContact[]): Row[] {
  return contacts.map((contact) => ({
    key: nextKey++,
    name: contact.name,
    phone: contact.phone ?? "",
    address: contact.address ?? "",
  }));
}

function contactsOf(rows: Row[]): EmergencyContact[] {
  return rows
    .map((row) => ({ name: row.name.trim(), phone: row.phone.trim() || null, address: row.address.trim() || null }))
    .filter((contact) => contact.name || contact.phone || contact.address);
}

function sameContacts(a: EmergencyContact[], b: EmergencyContact[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 비상 연락 (DEC-160) on 행사 설정: the lines the participant home card shows, typed by the operator.
 * Nothing is looked up. "+ 영사콜센터" appears for an event abroad. Saving needs EVENT_UPDATE and an
 * event that is not archived; without them the lines show read-only.
 */
export function EmergencyContactsForm({ event }: { event: EventDetail }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const stored = useQuery({
    queryKey: queryKeys.emergencyContacts(eventId),
    queryFn: ({ signal }) => getEmergencyContacts(eventId, signal),
  });
  if (!stored.data) return null;
  const mayEdit =
    event.lifecycleStatus !== "ARCHIVED" && (permissions.data?.effective.includes("EVENT_UPDATE") ?? false);
  if (!mayEdit && stored.data.length === 0) return null;
  return (
    <ContactsEditor
      // A fresh read (another operator saved) starts the editor again from it.
      key={JSON.stringify(stored.data)}
      eventId={eventId}
      stored={stored.data}
      abroad={isLocalTime(eventTimeZone(event))}
      mayEdit={mayEdit}
      onSaved={(saved) => queryClient.setQueryData(queryKeys.emergencyContacts(eventId), saved)}
    />
  );
}

function ContactsEditor({
  eventId,
  stored,
  abroad,
  mayEdit,
  onSaved,
}: {
  eventId: string;
  stored: EmergencyContact[];
  abroad: boolean;
  mayEdit: boolean;
  onSaved: (saved: EmergencyContact[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => rowsOf(stored));
  const [missing, setMissing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const save = useMutation({
    mutationFn: (contacts: EmergencyContact[]) => putEmergencyContacts(eventId, contacts),
    onSuccess: onSaved,
  });

  const draft = contactsOf(rows);
  const changed = !sameContacts(draft, stored);
  const full = rows.length >= EMERGENCY_MAX;
  const hasConsular = rows.some((row) => row.phone.replace(/\D/g, "") === "82232100404");

  function change(key: number, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setMissing(false);
  }

  function add(contact: { name: string; phone?: string | null }) {
    const key = nextKey++;
    setRows((current) => [...current, { key, name: contact.name, phone: contact.phone ?? "", address: "" }]);
    // The new line's name box, so the operator types the person or place after the word.
    requestAnimationFrame(() => {
      const input = list.current?.querySelector<HTMLInputElement>(`[data-row="${key}"] input`);
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.some((contact) => !contact.name || (!contact.phone && !contact.address))) {
      setMissing(true);
      return;
    }
    save.mutate(draft);
  }

  return (
    <form className="event-info emergency-contacts" aria-labelledby="emergency-contacts-title" onSubmit={submit}>
      <h3 id="emergency-contacts-title" className="event-info__title">
        비상 연락
      </h3>
      <p className="emergency-contacts__note">이 행사 참가자 화면에만 보여요.</p>
      <fieldset className="emergency-contacts__fields" disabled={!mayEdit || save.isPending}>
        {rows.length > 0 ? (
          <div className="emergency-contacts__head" aria-hidden="true">
            <span>이름</span>
            <span>전화</span>
            <span>주소</span>
          </div>
        ) : null}
        <div ref={list} className="emergency-contacts__list">
          {rows.map((row, index) => (
            <div key={row.key} data-row={row.key} className="emergency-contacts__row">
              <input
                className="emergency-contacts__input"
                aria-label={`${index + 1}번째 이름`}
                placeholder="이름"
                maxLength={EMERGENCY_NAME_MAX}
                value={row.name}
                onChange={(e) => change(row.key, { name: e.target.value })}
              />
              <input
                className="emergency-contacts__input"
                aria-label={`${index + 1}번째 전화`}
                placeholder="전화"
                inputMode="tel"
                maxLength={EMERGENCY_PHONE_MAX}
                value={row.phone}
                onChange={(e) => change(row.key, { phone: e.target.value })}
                onBlur={(e) => {
                  const hyphenated = normalizeKoreanPhone(e.target.value);
                  if (hyphenated && hyphenated !== e.target.value) change(row.key, { phone: hyphenated });
                }}
              />
              <input
                className="emergency-contacts__input"
                aria-label={`${index + 1}번째 주소`}
                placeholder="주소"
                maxLength={EMERGENCY_ADDRESS_MAX}
                value={row.address}
                onChange={(e) => change(row.key, { address: e.target.value })}
              />
              {mayEdit ? (
                <button
                  type="button"
                  className="emergency-contacts__remove"
                  aria-label={`${index + 1}번째 줄 빼기`}
                  onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                >
                  <CloseIcon />
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {mayEdit && !full ? (
          <div className="emergency-contacts__starters">
            {STARTERS.map((word) => (
              <Button key={word} variant="secondary" size={32} onClick={() => add({ name: `${word} ` })}>
                + {word}
              </Button>
            ))}
            {abroad && !hasConsular ? (
              <Button variant="secondary" size={32} onClick={() => add(CONSULAR_CALL_CENTER)}>
                + 영사콜센터
              </Button>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      {missing ? <p className="event-flow__alert">이름과 전화 또는 주소를 넣어 주세요.</p> : null}
      {save.isError ? <p className="event-flow__alert">저장하지 못했어요. 잠시 후 다시 시도해 주세요.</p> : null}
      {mayEdit ? (
        <div className="emergency-contacts__actions">
          <Button type="submit" loading={save.isPending} disabled={!changed} aria-label="비상 연락 저장">
            저장
          </Button>
        </div>
      ) : null}
    </form>
  );
}
