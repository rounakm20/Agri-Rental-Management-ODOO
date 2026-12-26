import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { Button, Card, Empty, ErrorBox, Input, Loading, Status, useToast } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { date as formatDate, dateTime, money, number, seasonName } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName } from './text.js';
import { useLang } from './useLang.js';

// Takes the whole track link or only its last part
const tokenFrom = (text) => text.match(/\/track\/([^/?#\s]+)/)?.[1] || text.trim();

function BookingRow({ booking, lang, t }) {
  const status = t.trackSteps.find((s) => s.key === booking.status)?.label || t.trackOther[booking.status];
  const size = [
    booking.days && `${booking.days} ${t.unitDay}`,
    booking.hours && `${booking.hours} ${t.unitHour}`,
    booking.acres && `${number(booking.acres, 2)} ${t.unitAcre}`,
  ].filter(Boolean).join(', ');
  return (
    <li>
      <Link
        to={`/track/${booking.track_token}`}
        className="flex items-center gap-3 rounded-lg border border-line bg-card p-4 transition-colors duration-150 hover:border-brand"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <p className="text-lg font-semibold text-ink">{booking.tool_name || serviceDisplayName(booking.service, lang)}</p>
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

function BillRow({ bill, lang, t }) {
  return (
    <li>
      <Link
        to={`/bill/${bill.public_token}`}
        className="flex items-center gap-3 rounded-lg border border-line bg-card p-4 transition-colors duration-150 hover:border-brand"
      >
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-ink">{seasonName(bill.season, lang)}</p>
          <p className="text-sm tabular-nums text-muted">
            {t.billTotal} {money(bill.total)} · {t.billPaid} {money(bill.paid)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <Status value={bill.due > 0 ? 'due' : 'paid'} label={bill.due > 0 ? t.billDue : t.billAllPaid} />
          {bill.due > 0 ? <p className="text-lg font-semibold tabular-nums text-ink">{money(bill.due)}</p> : null}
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

  const billsApi = useApi('/my/bills', { every: 15000 });

  const due = (billsApi.data || []).reduce((sum, bill) => sum + bill.due, 0);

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
        billsApi.reload();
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
            {user.name}, {user.village}{' · '}
            <Link to="/change-pin" className="font-medium text-brand underline underline-offset-4">
              {t.changePinTitle}
            </Link>
          </p>
        </div>

        {due > 0 ? (
          <a href="#bills" className="block rounded-lg border border-butter-deep bg-butter p-4 hover:border-brand">
            <p className="text-base font-medium text-ink">{t.myDue}</p>
            <p className="text-3xl font-bold tabular-nums text-brand">{money(due)}</p>
            <p className="text-sm text-ink">{t.myDueText}</p>
          </a>
        ) : null}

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

        {data?.some((b) => b.status === 'billed') ? (
          <section id="bills" className="scroll-mt-20 space-y-3">
            <h2 className="font-display text-2xl leading-snug text-brand">{t.myBills}</h2>
            {billsApi.error && !billsApi.data ? (
              <ErrorBox error={billsApi.error} onRetry={billsApi.reload} retryLabel={t.tryAgain} />
            ) : null}
            <ul className="space-y-3">
              {(billsApi.data || []).map((bill) => (
                <BillRow key={bill.id} bill={bill} lang={lang} t={t} />
              ))}
            </ul>
            <p className="text-sm text-muted">{t.myBillsNote}</p>
          </section>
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
