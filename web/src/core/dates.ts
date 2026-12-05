const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDate(s: string): number {
  const m = ISO_DATE.exec(s);
  if (!m) throw new Error(`"${s}" is not a YYYY-MM-DD date`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new Error(`"${s}" is not a real date`);
  }
  return ms;
}

export function isDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  try {
    parseDate(s);
    return true;
  } catch {
    return false;
  }
}

export function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return formatDate(parseDate(date) + n * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to) - parseDate(from)) / DAY_MS);
}

export function weekday(date: string): number {
  return new Date(parseDate(date)).getUTCDay();
}
