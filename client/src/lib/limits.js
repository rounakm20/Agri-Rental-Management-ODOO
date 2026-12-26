// The same limits as on the server, in services/farmerInput.js
export const NAME_MAX = 50;
export const PLACE_MAX = 60;
export const LINE_MAX = 120;
export const DAYS_MAX = 365;
export const HOURS_MAX = 24;

const NAME = /^\p{L}[\p{L}\p{M}\u200c\u200d .'’-]*$/u;
export const isName = (text) => text.length >= 2 && text.length <= NAME_MAX && NAME.test(text);
export const isPhone = (digits) => /^[6-9]\d{9}$/.test(digits);
export const isPincode = (text) => /^[1-9]\d{5}$/.test(text);
export const isPlace = (text) => text.length >= 2 && text.length <= PLACE_MAX && /\p{L}/u.test(text);
export const isWhole = (value, max) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= max;

// What a box keeps while someone types. A name has no digits, a number has at most 10.
export const typedName = (value) => value.replace(/[0-9०-९]/g, '').slice(0, NAME_MAX);
export const typedDigits = (value, max) => value.replace(/\D/g, '').slice(0, max);
export function typedPhone(value) {
  const text = value.trim();
  if (/^\+9?1?$/.test(text)) return text; // still typing +91
  const digits = text.replace(/^\+\s*91/, '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2); // pasted
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}
