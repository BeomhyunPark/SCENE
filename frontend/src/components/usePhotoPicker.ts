import { useEffect, useRef, useState } from "react";
import { PASTE_PHOTOS_MAX, prepareCapture, preparePhoto, repaint, type MaskBox, type PastePhoto } from "./schedulePastePhotos";

/** 사진 is one picture each; 캡처 may be one long scroll, cut into several. */
export type PhotoWord = "사진" | "캡처";

export type PhotoPick = {
  word: PhotoWord;
  photos: PastePhoto[];
  /** What the server takes. */
  images: { mediaType: "image/jpeg"; data: string }[];
  shrinking: boolean;
  note: string | null;
  choose: (files: File[]) => Promise<void>;
  remove: (key: string) => void;
  saveBoxes: (key: string, boxes: MaskBox[]) => Promise<void>;
};

/**
 * Up to five photos for an AI to read (#884). Each is painted on this device before anything is sent:
 * a photo that cannot be read is not added.
 */
export function usePhotoPicker(word: PhotoWord): PhotoPick {
  const [photos, setPhotos] = useState<PastePhoto[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const urls = useRef<string[]>([]);
  const gone = useRef(false);

  useEffect(() => {
    urls.current = photos.map((photo) => photo.url);
  }, [photos]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  async function choose(files: File[]) {
    let room = PASTE_PHOTOS_MAX - photos.length;
    setNote(files.length > room ? `${word === "사진" ? "사진은" : "캡처는"} ${PASTE_PHOTOS_MAX}장까지예요.` : null);
    if (room <= 0) return;
    setShrinking(true);
    const added: PastePhoto[] = [];
    let unreadable = false;
    const chosen = files.slice(0, room);
    for (const [index, file] of chosen.entries()) {
      const key = `${Date.now()}-${index}`;
      try {
        // Every file still waiting keeps a place.
        const made = word === "캡처" ? await prepareCapture(file, key, room - (chosen.length - 1 - index)) : [await preparePhoto(file, key)];
        added.push(...made);
        room -= made.length;
      } catch {
        unreadable = true;
        room -= 1;
      }
    }
    if (gone.current) {
      added.forEach((photo) => URL.revokeObjectURL(photo.url));
      return;
    }
    if (unreadable) setNote(`읽을 수 없는 ${word}${word === "사진" ? "이에요" : "예요"}.`);
    setPhotos((current) => [...current, ...added]);
    setShrinking(false);
  }

  function remove(key: string) {
    photos.filter((photo) => photo.key === key).forEach((photo) => URL.revokeObjectURL(photo.url));
    setPhotos((current) => current.filter((photo) => photo.key !== key));
    setNote(null);
  }

  async function saveBoxes(key: string, boxes: MaskBox[]) {
    const photo = photos.find((item) => item.key === key);
    if (!photo) return;
    const next = await repaint(photo, boxes);
    URL.revokeObjectURL(photo.url);
    setPhotos((current) => current.map((item) => (item.key === key ? next : item)));
  }

  return { word, photos, images: photos.map(({ mediaType, data }) => ({ mediaType, data })), shrinking, note, choose, remove, saveBoxes };
}
