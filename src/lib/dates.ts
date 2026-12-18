// All "today" / month logic runs in Pakistan time, matching the backend
// (which groups dates with Asia/Karachi).

const TZ = 'Asia/Karachi';

/** YYYY-MM-DD for an instant, in Pakistan time. */
export function toKarachiISODate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function todayISO(): string {
  return toKarachiISODate(new Date());
}

/** Shift a YYYY-MM-DD date by whole days. */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function monthKeyOf(iso: string): string {
  return iso.slice(0, 7);
}

/** First and last day of a 'YYYY-MM' month. */
export function monthRange(monthKey: string): { from: string; to: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${monthKey}-01`, to: `${monthKey}-${String(last).padStart(2, '0')}` };
}

const MONTH_LONG = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const MONTH_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const DAY_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const DAY_LONG = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ });

/** The current month and the two before it, newest first. */
export function buildMonthOptions(): { key: string; label: string; shortLabel: string }[] {
  const today = todayISO();
  const [y, m] = today.split('-').map(Number);
  return [0, 1, 2].map((back) => {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    return {
      key: d.toISOString().slice(0, 7),
      label: MONTH_LONG.format(d),
      shortLabel: MONTH_SHORT.format(d),
    };
  });
}

export const MONTH_OPTIONS = buildMonthOptions();

/** "Dec 18" */
export function shortDayLabel(iso: string): string {
  return DAY_SHORT.format(new Date(`${iso}T00:00:00Z`));
}

/** "Dec 18, 2026" */
export function longDayLabel(iso: string): string {
  return DAY_LONG.format(new Date(`${iso}T00:00:00Z`));
}

/** "Mon" */
export function weekdayLabel(iso: string): string {
  return WEEKDAY.format(new Date(`${iso}T00:00:00Z`));
}

/** "Today" / "Yesterday" / "Dec 15" */
export function relativeDayLabel(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === addDaysISO(today, -1)) return 'Yesterday';
  return shortDayLabel(iso);
}

/** "3:45 PM" in Pakistan time. */
export function timeLabel(instant: string): string {
  return TIME.format(new Date(instant));
}

/**
 * Turn a free-text date ("Today", "kal", "Yesterday", "Dec 16, 2026",
 * "2026-12-16") into YYYY-MM-DD. Falls back to today.
 */
export function resolveDateISO(label: string | undefined | null): string {
  const today = todayISO();
  const text = (label || '').trim().toLowerCase();
  if (!text || text.includes('today') || text.includes('aaj')) return today;
  if (text.includes('yesterday') || /\bkal\b/.test(text)) return addDaysISO(today, -1);
  const isoMatch = text.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const parsed = Date.parse(`${label} UTC`);
  if (!Number.isNaN(parsed)) {
    const iso = new Date(parsed).toISOString().slice(0, 10);
    // A label without a year ("Dec 16") parses to 2001: use this year instead.
    return /\d{4}/.test(text) ? iso : `${today.slice(0, 4)}${iso.slice(4)}`;
  }
  return today;
}

/**
 * The timestamp to store for a transaction on a given day: "now" for today,
 * otherwise midday Pakistan time so it can never slip into another day.
 */
export function occurredAtFor(iso: string): string {
  return iso === todayISO() ? new Date().toISOString() : `${iso}T12:00:00+05:00`;
}
