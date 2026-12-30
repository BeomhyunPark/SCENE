import { isIos, isKakaoTalk } from "../../pwa/installPrompt";

/**
 * How this phone saves the picture (DEC-184). iPhone: the share sheet, which has 이미지 저장 (a download would go to
 * 파일, not 사진). KakaoTalk's own browser saves no file made on the page, so without the share sheet the page opens
 * in the phone's browser. Everywhere else: a download.
 */
export type KeepsakeSaving = "share" | "outside" | "download";

export function keepsakeSaving(file: File, win: Window = window): KeepsakeSaving {
  if ((isIos(win) || isKakaoTalk(win)) && canShare(file, win)) return "share";
  return isKakaoTalk(win) ? "outside" : "download";
}

function canShare(file: File, win: Window): boolean {
  try {
    return typeof win.navigator.share === "function" && win.navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

/** The picture as a file named after the event. */
export function keepsakeFile(blob: Blob, name: string): File {
  return new File([blob], `${name.replace(/[\\/:*?"<>|]/g, " ").trim() || "SCENE"}.jpg`, { type: blob.type || "image/jpeg" });
}

export async function saveKeepsake(file: File): Promise<void> {
  if (keepsakeSaving(file) === "share") {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // Closed without choosing: nothing to do. Anything else falls through to a download.
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
