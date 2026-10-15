// The order of the check queue the admin is working through, kept for this browser tab only.
const KEY = 'checkQueue';

export function saveQueue(ids: string[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable: "Next parish" falls back to the Checks list.
  }
}

export function nextInQueue(currentId: string): string | null {
  try {
    const ids = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as string[];
    const i = ids.indexOf(currentId);
    return i >= 0 && i + 1 < ids.length ? ids[i + 1]! : null;
  } catch {
    return null;
  }
}
