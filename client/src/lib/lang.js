import { useSyncExternalStore } from 'react';
import { HINDI } from './hindi.js';

// One language choice for the whole app, kept on this phone or computer
const LANG_KEY = 'dharti_lang';
const listeners = new Set();

function readStoredLang() {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'hi' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'hi';
}

let lang = readStoredLang();
document.documentElement.lang = lang; // for screen readers and the browser

export const currentLang = () => lang;
export const currentLocale = () => (lang === 'hi' ? 'hi-IN' : 'en-IN');

export function toggleLang() {
  lang = lang === 'hi' ? 'en' : 'hi';
  document.documentElement.lang = lang;
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore storage errors
  }
  listeners.forEach((tell) => tell());
}

const subscribe = (tell) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};

// A page that uses tr() calls this once, so it shows the new language at once
export const useAppLang = () => useSyncExternalStore(subscribe, currentLang);

// tr('Edit') or tr('Overdue by {n} hrs', { n: 4 }). Office pages are written in English, and
// hindi.js has the Hindi. A text that is not there, such as a farmer's name, stays as it is.
export function tr(text, values) {
  if (typeof text !== 'string') return text;
  const found = lang === 'hi' && Object.hasOwn(HINDI, text) ? HINDI[text] : text;
  return values ? found.replace(/\{(\w+)\}/g, (_, key) => values[key]) : found;
}
