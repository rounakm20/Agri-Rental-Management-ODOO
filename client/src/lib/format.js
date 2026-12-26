import { currentLang, currentLocale } from './lang.js';

const IST = 'Asia/Kolkata';

export function money(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  const rounded = Math.round(num);
  return '₹' + rounded.toLocaleString('en-IN');
}

export function number(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', {
    maximumFractionDigits: decimals,
  });
}

export function date(value, locale = currentLocale()) {
  if (!value) return '—';
  // Handle pure YYYY-MM-DD without UTC day shift
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 6, 30, 0));
    return new Intl.DateTimeFormat(locale, {
      timeZone: IST,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    timeZone: IST,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function time(value, locale = currentLocale()) {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    timeZone: IST,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

export function dateTime(value, locale = currentLocale()) {
  if (!value) return '—';
  return `${date(value, locale)}, ${time(value, locale)}`;
}

export function phone(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return String(value ?? '');
}

export function cleanPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function todayISO() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function priceUnitLabel(unit, lang = 'en') {
  if (lang === 'hi') {
    if (unit === 'hour') return 'घंटा';
    if (unit === 'acre') return 'एकड़';
    if (unit === 'day') return 'दिन';
    return unit;
  }
  if (unit === 'hour') return 'hour';
  if (unit === 'acre') return 'acre';
  if (unit === 'day') return 'day';
  return unit;
}

// 'winter-2026' becomes 'Winter 2026-27'. Other text stays as it is.
export function seasonName(season, lang = currentLang()) {
  const [, kind, year] = /^(monsoon|winter)-(\d{4})$/.exec(season ?? '') || [];
  if (!kind) return season || '—';
  const names = lang === 'hi' ? { monsoon: 'मानसून', winter: 'सर्दी' } : { monsoon: 'Monsoon', winter: 'Winter' };
  return kind === 'winter' ? `${names.winter} ${year}-${String(Number(year) + 1).slice(2)}` : `${names.monsoon} ${year}`;
}

// 'House 12, Sanwer, Tehsil Sanwer, District Indore, Madhya Pradesh 453551'. Empty parts are left out.
export function fullAddress(address, village, lang = currentLang()) {
  const { address_line: line, tehsil, district, pincode } = address || {};
  const [T, D, state] = lang === 'hi' ? ['तहसील', 'जिला', 'मध्य प्रदेश'] : ['Tehsil', 'District', 'Madhya Pradesh'];
  return [
    line,
    village,
    tehsil && `${T} ${tehsil}`,
    district && `${D} ${district}`,
    pincode && `${state} ${pincode}`,
  ].filter(Boolean).join(', ');
}
