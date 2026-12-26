import { useCallback, useState } from 'react';
import { TEXT } from './text.js';

const LANG_KEY = 'dharti_lang';

function readStoredLang() {
  try {
    const val = window.localStorage.getItem(LANG_KEY);
    if (val === 'hi' || val === 'en') return val;
  } catch {
    // ignore storage errors
  }
  return 'hi';
}

export function useLang() {
  const [lang, setLang] = useState(readStoredLang);

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next = prev === 'hi' ? 'en' : 'hi';
      try {
        window.localStorage.setItem(LANG_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  return { lang, t: TEXT[lang], toggleLang };
}
