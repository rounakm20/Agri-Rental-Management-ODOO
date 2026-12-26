import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '../../components/index.js';
import { MachineArt } from './MachineArt.jsx';
import { PublicHeader } from './PublicHeader.jsx';

// The frame around the login and signup forms
export function AccountPage({ lang, t, toggleLang, title, sub, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main className="grid flex-1 lg:grid-cols-2">
        <div className="hidden flex-col justify-between overflow-hidden bg-brand px-12 pt-16 text-butter lg:flex">
          <p className="max-w-lg font-display text-5xl leading-snug">{t.loginAside}</p>
          <MachineArt kind="tractor" onDark className="block w-full max-w-xl" />
        </div>

        <div className="flex items-start justify-center px-4 py-10 sm:px-6 lg:items-center">
          <div className="w-full max-w-md">
            <h1 className="font-display text-3xl leading-snug text-brand sm:text-4xl sm:leading-snug">{title}</h1>
            <p className="mt-1 text-base text-muted">{sub}</p>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

export function PinInput({ t, ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? 'text' : 'password'} inputMode="numeric" maxLength={6} className="pr-14" {...rest} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? t.hidePin : t.showPin}
        className="absolute top-6.5 right-0 flex h-12 w-12 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-ink md:h-10"
      >
        {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
      </button>
    </div>
  );
}
