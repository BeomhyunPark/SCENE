/**
 * Until DEC-193 the 시트 AI conversations were kept on the device (DEC-162); now they are on the server with the
 * rest of AI에게 묻기. An ask may name a participant, so what an earlier version left here goes.
 */
export function dropKeptChats(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith("scene.sheetChat.")) localStorage.removeItem(key);
  } catch {
    // Storage refused: nothing was kept either.
  }
}
