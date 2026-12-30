import { useEffect, useRef, useState } from "react";
import { prepareCapture, readContacts, type MaskBox } from "../schedulePastePhotos";
import { NO_LABELS, coverBoxes, learn, type PlanLabels } from "./planMask";
import { LockedPdf, openPdf } from "./planPdf";
import { PLAN_PAGES_MAX, coverAgain, letGo, makePage, type PlanPage } from "./planPages";

export type PlanFiles = {
  /** The first file's name. */
  name: string;
  pages: PlanPage[];
  labels: PlanLabels;
  busy: boolean;
  note: string;
  add: (files: File[]) => Promise<void>;
  remove: (key: string) => void;
  saveBoxes: (key: string, boxes: MaskBox[]) => Promise<void>;
};

/** Fewer letters than this on a page of a PDF: a scan. */
const SCAN_LETTERS = 20;

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/**
 * The pages of the chosen files, each covered on this device before anything is sent (DEC-191). In a
 * PDF the names and contacts are found by its text; in a photo or a scan only contacts are, by the
 * text reader of 일정표 사진 (#884).
 */
export function usePlanFiles(): PlanFiles {
  const [name, setName] = useState("");
  const [pages, setPages] = useState<PlanPage[]>([]);
  const [labels, setLabels] = useState<PlanLabels>(NO_LABELS);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const held = useRef<PlanPage[]>([]);
  const gone = useRef(false);

  useEffect(() => {
    held.current = pages;
  }, [pages]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      held.current.forEach(letGo);
    };
  }, []);

  /** False once the screen is closed: the page is let go. */
  function show(page: PlanPage): boolean {
    if (gone.current) {
      letGo(page);
      return false;
    }
    setPages((current) => [...current, page]);
    return true;
  }

  async function add(files: File[]) {
    setBusy(true);
    setNote("");
    if (!name && files[0]) setName(files[0].name);
    let known = labels;
    let room = PLAN_PAGES_MAX - pages.length;
    for (const [at, file] of files.entries()) {
      const key = `${Date.now()}-${at}`;
      if (room <= 0) {
        setNote(`${PLAN_PAGES_MAX}쪽까지 넣을 수 있어요.`);
        break;
      }
      try {
        if (isPdf(file)) {
          const { pages: read, total, close } = await openPdf(file, room);
          try {
            if (total > room) setNote(`${PLAN_PAGES_MAX}쪽까지 넣을 수 있어요.`);
            const before = known;
            known = learn(
              read.map((page) => page.lines),
              known,
            );
            setLabels(known);
            await coverNew(before, known);
            for (const [index, page] of read.entries()) {
              const canvas = await page.draw();
              const scan = page.lines.reduce((sum, line) => sum + line.text.trim().length, 0) < SCAN_LETTERS;
              const boxes = scan ? await readContacts(canvas) : coverBoxes(page.lines, known, canvas.width, canvas.height);
              if (!show(await makePage(`${key}-${index}`, canvas, boxes, scan ? null : page.lines))) return;
              room -= 1;
            }
          } finally {
            close();
          }
        } else if (file.type.startsWith("image/")) {
          for (const photo of await prepareCapture(file, key, room)) {
            URL.revokeObjectURL(photo.url);
            if (!show(await makePage(photo.key, photo.source, photo.boxes, null))) return;
            room -= 1;
          }
        } else {
          setNote("PDF나 사진만 넣을 수 있어요.");
        }
      } catch (error) {
        setNote(error instanceof LockedPdf ? "암호가 걸린 PDF예요." : "읽을 수 없는 파일이에요.");
      }
    }
    if (!gone.current) setBusy(false);
  }

  /** People first seen in a later file, on the pages already here. Boxes the operator changed stay. */
  async function coverNew(before: PlanLabels, now: PlanLabels) {
    if (now.names.length === before.names.length && now.contacts.length === before.contacts.length) return;
    const isNew = ({ label = "" }: MaskBox) => {
      const number = Number(label.replace(/\D/g, ""));
      return number > (label.startsWith("이름") ? before.names.length : before.contacts.length);
    };
    for (const page of held.current) {
      const more = page.lines ? coverBoxes(page.lines, now, page.width, page.height).filter(isNew) : [];
      if (more.length > 0) await saveBoxes(page.key, [...page.boxes, ...more]);
    }
  }

  function remove(key: string) {
    pages.filter((page) => page.key === key).forEach(letGo);
    const left = pages.filter((page) => page.key !== key);
    setPages(left);
    setNote("");
    if (left.length === 0) {
      setName("");
      setLabels(NO_LABELS);
    }
  }

  async function saveBoxes(key: string, boxes: MaskBox[]) {
    const page = held.current.find((item) => item.key === key);
    if (!page) return;
    const next = await coverAgain(page, boxes);
    URL.revokeObjectURL(page.maskedUrl);
    setPages((current) => current.map((item) => (item.key === key ? next : item)));
  }

  return { name, pages, labels, busy, note, add, remove, saveBoxes };
}
