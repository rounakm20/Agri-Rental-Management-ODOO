import { Link, useParams } from 'react-router';
import { Card, ErrorBox, Loading, Status } from '../../components/index.js';
import { date as formatDate, dateTime, number } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { AccountLink } from './AccountLink.jsx';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName } from './text.js';
import { useLang } from './useLang.js';

const ORDER = ['requested', 'confirmed', 'scheduled', 'in_progress', 'finished', 'billed'];

export function Track() {
  const { token } = useParams();
  const { lang, t, toggleLang } = useLang();
  // Checks again on its own, so the farmer sees it when staff confirm
  const trackApi = useApi(token ? `/public/track/${encodeURIComponent(token)}` : null, { every: 15000 });

  const data = trackApi.data;
  const currentIdx = data ? ORDER.indexOf(data.status) : -1;

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <Link to="/" className="text-sm font-medium text-brand hover:underline">
            {t.backHome}
          </Link>
          <h1 className="mt-2 font-display text-3xl leading-snug text-brand">{t.trackTitle}</h1>
        </div>

        {trackApi.loading ? <Loading /> : null}
        {trackApi.error ? (
          <ErrorBox error={trackApi.error} onRetry={trackApi.reload} />
        ) : null}

        {!trackApi.loading && !trackApi.error && data ? (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-muted">{t.trackBookingNo}</p>
                  <p className="mt-0.5 text-2xl font-semibold tabular-nums text-ink">
                    {data.booking_no}
                  </p>
                </div>
                <Status
                  value={data.status}
                  label={t.trackSteps.find((s) => s.key === data.status)?.label || t.trackOther[data.status]}
                />
              </div>

              {data.status === 'disputed' ? (
                <div className="mt-4 rounded-lg border border-bad bg-page p-3 text-sm text-bad">
                  {t.trackDisputed}
                </div>
              ) : null}
              {data.status === 'cancelled' ? (
                <div className="mt-4 rounded-lg border border-line bg-page p-3 text-sm text-muted">
                  {t.trackCancelled}
                </div>
              ) : null}

              {/* Status steps */}
              {data.status !== 'cancelled' ? (
                <ol className="mt-6 space-y-3" aria-label={t.trackTitle}>
                  {t.trackSteps.map((step, idx) => {
                    const reached = currentIdx >= idx;
                    const active = currentIdx === idx;
                    return (
                      <li key={step.key} className="flex items-center gap-3">
                        <span
                          className={`h-3 w-3 shrink-0 rounded-full border ${
                            reached
                              ? 'border-brand bg-brand'
                              : 'border-line bg-card'
                          }`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-base ${
                            active
                              ? 'font-semibold text-ink'
                              : reached
                              ? 'text-ink'
                              : 'text-muted'
                          }`}
                        >
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : null}
            </Card>

            <Card>
              <dl className="divide-y divide-line text-base">
                <div className="flex justify-between gap-4 py-3 first:pt-0">
                  <dt className="text-muted">{t.trackService}</dt>
                  <dd className="text-right font-medium text-ink">
                    {data.tool_name || serviceDisplayName(data.service, lang)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{t.trackVillage}</dt>
                  <dd className="text-right font-medium text-ink">{data.village}</dd>
                </div>
                {data.acres !== null && data.acres !== undefined ? (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">{t.trackArea}</dt>
                    <dd className="text-right font-medium tabular-nums text-ink">
                      {number(data.acres, 2)} {t.unitAcre}
                    </dd>
                  </div>
                ) : null}
                {data.days ? (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">{t.trackDays}</dt>
                    <dd className="text-right font-medium tabular-nums text-ink">
                      {data.days} {t.unitDay}
                    </dd>
                  </div>
                ) : null}
                {data.hours ? (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">{t.toolHours}</dt>
                    <dd className="text-right font-medium tabular-nums text-ink">{data.hours}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{t.trackDate}</dt>
                  <dd className="text-right font-medium text-ink">
                    {formatDate(data.wanted_on, t.locale)}
                  </dd>
                </div>
                {data.queue_position ? (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">{t.trackQueue}</dt>
                    <dd className="text-right font-semibold tabular-nums text-ink">
                      #{data.queue_position}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{t.trackTime}</dt>
                  <dd className="text-right font-medium text-ink">
                    {data.starts_at ? dateTime(data.starts_at, t.locale) : t.trackNotScheduled}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-3 last:pb-0">
                  <dt className="text-muted">{t.trackOperator}</dt>
                  <dd className="text-right font-medium text-ink">
                    {data.operator_name || t.trackNotScheduled}
                  </dd>
                </div>
              </dl>
            </Card>
            <Link
              to={`/booking-bill/${token}`}
              className="flex min-h-12 items-center justify-center rounded-lg bg-brand px-6 text-base font-semibold text-butter transition-colors duration-150 hover:bg-brand-deep"
            >
              {t.slipTitle}
            </Link>
            <AccountLink t={t} token={token} />
          </>
        ) : null}
      </main>
    </div>
  );
}
