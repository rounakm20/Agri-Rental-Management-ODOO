import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { Button, Card, Empty, ErrorBox, Input, Loading, Status, useToast } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { date as formatDate, dateTime, number } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName } from './text.js';
import { useLang } from './useLang.js';

// Takes the whole track link or only its last part
const tokenFrom = (text) => text.match(/\/track\/([^/?#\s]+)/)?.[1] || text.trim();

function BookingRow({ booking, lang, t }) {
  const status = t.trackSteps.find((s) => s.key === booking.status)?.label || t.trackOther[booking.status];
  const size = booking.days ? `${booking.days} ${t.unitDay}` : `${number(booking.acres, 2)} ${t.unitAcre}`;
  return (
    <li>
      <Link
        to={`/track/${booking.track_token}`}
        className="flex items-center gap-3 rounded-lg border border-line bg-card p-4 transition-colors duration-150 hover:border-brand"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <p className="text-lg font-semibold text-ink">{serviceDisplayName(booking.service, lang)}</p>
            <Status value={booking.status} label={status} />
          </div>
          <p className="text-base text-ink">
            {booking.starts_at ? dateTime(booking.starts_at, t.locale) : formatDate(booking.wanted_on, t.locale)}
          </p>
          <p className="text-sm text-muted">
            {booking.booking_no} · {booking.village} · {size}
            {booking.queue_position ? ` · ${t.trackQueue} ${booking.queue_position}` : ''}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function MyBookings() {
  const { lang, t, toggleLang } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const toAdd = useLocation().state?.add; // comes from a track page
  const { data, loading, error, reload } = useApi('/my/bookings', { every: 15000 });

  const [link, setLink] = useState('');
  const [addError, setAddError] = useState(null);
  const [adding, setAdding] = useState(false);

  const addBooking = useCallback(
    async (token) => {
      setAdding(true);
      setAddError(null);
      try {
        const added = await api('POST', '/my/bookings', { track_token: token });
        toast(`${added.booking_no}: ${t.addDone}`);
        setLink('');
        reload();
      } catch (err) {
        setAddError(err?.status === 404 ? t.errAdd : err?.message);
      } finally {
        setAdding(false);
      }
    },
    // reload and toast change on every render, but always do the same
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t]
  );

  // Clear it first, so going back or refreshing does not add it again
  useEffect(() => {
    if (!toAdd) return;
    navigate('/my-bookings', { replace: true, state: null });
    addBooking(toAdd);
  }, [toAdd, navigate, addBooking]);

  const handleAdd = (e) => {
    e.preventDefault();
    const token = tokenFrom(link);
    if (token) addBooking(token);
    else setAddError(t.errLink);
  };

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="font-display text-3xl leading-snug text-brand sm:text-4xl sm:leading-snug">{t.myTitle}</h1>
          <p className="mt-1 text-base text-muted">
            {user.name}, {user.village}
          </p>
        </div>

        <Link
          to="/rent"
          className="flex min-h-12 items-center justify-center rounded-lg bg-brand px-6 text-lg font-semibold text-butter transition-colors duration-150 hover:bg-brand-deep"
        >
          {t.rentTitle}
        </Link>

        {loading && !data ? <Loading text={t.loading} /> : null}
        {error && !data ? <ErrorBox error={error} onRetry={reload} retryLabel={t.tryAgain} /> : null}
        {data?.length === 0 ? <Empty title={t.myEmpty} text={t.myEmptyText} /> : null}
        {data?.length > 0 ? (
          <ul className="space-y-3">
            {data.map((b) => (
              <BookingRow key={b.track_token} booking={b} lang={lang} t={t} />
            ))}
          </ul>
        ) : null}

        <Card title={t.addTitle}>
          <form onSubmit={handleAdd} className="space-y-4" noValidate>
            <Input
              label={t.addLabel}
              hint={t.addHint}
              placeholder="https://.../track/..."
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setAddError(null);
              }}
              error={addError}
            />
            <Button type="submit" loading={adding} className="w-full sm:w-auto">
              {t.addBtn}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
