const KEY = 'classpulse.deviceId';

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** PocketBase dates look like "2026-11-05 11:43:57.123Z"; older iOS Safari can't parse the space. */
export const parseDate = (s: string) => new Date(s.replace(' ', 'T'));

export const formatTime = (iso: string) =>
  parseDate(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
