import { Link, useParams } from 'react-router';
import { PublicHeader } from './PublicHeader.jsx';
import { SlipBill } from './SlipBill.jsx';
import { useLang } from './useLang.js';

export function Slip() {
  const { token } = useParams();
  const { lang, t, toggleLang } = useLang();
  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="no-print font-display text-3xl leading-snug text-brand">{t.slipTitle}</h1>
        <SlipBill token={token} lang={lang} t={t} />
        <Link to={`/track/${token}`} className="no-print inline-block text-base font-medium text-brand underline underline-offset-4">
          {t.openTrack}
        </Link>
      </main>
    </div>
  );
}
