import { getLocale } from './i18n';

export const eur = (n?: number | null, compact = false) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat(getLocale() === 'en' ? 'en-GB' : 'nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, notation: compact ? 'compact' : 'standard' }).format(n);
export const num = (n?: number | null) => (n === null || n === undefined ? '—' : new Intl.NumberFormat(getLocale() === 'en' ? 'en-GB' : 'nl-NL').format(n));
export const date = (d?: string | Date | null) => {
  if (!d) return '—';
  const x = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00') : new Date(d);
  return x.toLocaleDateString(getLocale() === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const dateTime = (d?: string | Date | null) => (d ? new Date(d).toLocaleString(getLocale() === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export function relative(d?: string | Date | null) {
  if (!d) return '—';
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(getLocale() === 'en' ? 'en' : 'nl', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(-Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 45) return rtf.format(-Math.round(diff / 86400), 'day');
  if (abs < 86400 * 400) return rtf.format(-Math.round(diff / 86400 / 30), 'month');
  return rtf.format(-Math.round(diff / 86400 / 365), 'year');
}
export const daysUntil = (d?: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 864e5) : null);
