import { isIos, isKakaoTalk } from "../pwa/installPrompt";

/**
 * How this device saves a file made on the page (DEC-184, DEC-190). iPhone: the share sheet, which has 이미지 저장 and
 * 파일에 저장 (a download would put a picture in 파일, not 사진, and the home-screen app has no downloads at all).
 * KakaoTalk's own browser saves no file made on the page, so without the share sheet the page opens in the phone's
 * browser. Everywhere else: a download.
 */
export type Saving = "share" | "outside" | "download";

export function savingOf(file: File, win: Window = window): Saving {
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

/** The characters a file name cannot hold become spaces: an event is often named "봄 / 여름". */
export function fileOf(blob: Blob, fileName: string): File {
  return new File([blob], fileName.replace(/[\\/:*?"<>|]/g, " ").trim(), { type: blob.type });
}

/** The share sheet opens only just after a tap. A file that took longer to make has to wait for another one. */
export const needsTap = (file: File): boolean => savingOf(file) === "share" && navigator.userActivation?.isActive !== true;

/** An iPhone reads the file only after the person has answered its own question, so the address stays for a while. */
const KEEP_MS = 60_000;

/** Saves a file made or fetched on the page. `false` when the person closed the share sheet without choosing. */
export async function saveFile(blob: Blob, fileName: string): Promise<boolean> {
  const file = fileOf(blob, fileName);
  if (savingOf(file) === "share") {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      // Closed without choosing: nothing to do. Anything else falls through to a download.
      if (error instanceof DOMException && error.name === "AbortError") return false;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_MS);
  return true;
}
