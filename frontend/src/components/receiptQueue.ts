import { fitLongSide } from "./schedulePastePhotos";

/**
 * Receipt photos waiting to go up (DEC-159). A photo is shrunk on the phone (no longer than 1,568 px, the size
 * the model reads, as JPEG) and put here the moment it is taken, so a weak signal never loses one: the screen
 * sends them one by one while the phone is online, and a photo leaves this list only once the server has it.
 * Kept in IndexedDB, so closing the app keeps them too; without IndexedDB (an old browser, a test) they stay in
 * memory for this visit.
 */
export type QueuedReceipt = {
  clientId: string;
  eventId: string;
  mediaType: "image/jpeg";
  /** base64 without the `data:` prefix. */
  data: string;
  takenAt: number;
};

const DB = "scene-receipts";
const STORE = "queue";
const QUALITY = 0.85;
const memory = new Map<string, QueuedReceipt>();
const listeners = new Set<() => void>();

function database(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "clientId" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function request<T>(run: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T | null> {
  return database().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const tx = db.transaction(STORE, mode);
          const req = run(tx.objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

function changed() {
  for (const listener of listeners) listener();
}

export function onQueueChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** This event's waiting photos, oldest first. */
export async function queued(eventId: string): Promise<QueuedReceipt[]> {
  const stored = (await request<QueuedReceipt[]>((store) => store.getAll(), "readonly")) ?? [];
  const all = new Map<string, QueuedReceipt>();
  for (const item of [...stored, ...memory.values()]) all.set(item.clientId, item);
  return [...all.values()].filter((item) => item.eventId === eventId).sort((a, b) => a.takenAt - b.takenAt);
}

export async function enqueue(item: QueuedReceipt): Promise<void> {
  const saved = await request((store) => store.put(item), "readwrite");
  if (saved === null) memory.set(item.clientId, item);
  changed();
}

export async function dequeue(clientId: string): Promise<void> {
  memory.delete(clientId);
  await request((store) => store.delete(clientId), "readwrite");
  changed();
}

/** The photo as the JPEG that is kept and sent; null when the browser cannot draw it. */
export async function shrink(file: Blob): Promise<string | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const size = fitLongSide(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", QUALITY);
  const comma = url.indexOf(",");
  return comma < 0 ? null : url.slice(comma + 1);
}
