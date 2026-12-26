import { useState } from 'react';
import { Link } from 'react-router';
import { Phone, RefreshCw } from 'lucide-react';
import {
  Button,
  Empty,
  ErrorBox,
  Input,
  Loading,
  Page,
  Status,
} from '../../components/index.js';
import { fullAddress, number, time, todayISO } from '../../lib/format.js';
import { REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useOpLang } from './useOpLang.js';

function actionLabel(status, t) {
  if (status === 'scheduled') return t.actionStart;
  if (status === 'in_progress') return t.actionFinish;
  if (status === 'finished') return t.actionConfirm;
  return t.actionView;
}

export function MyJobs() {
  const { lang, t, toggleLang } = useOpLang();
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const jobsApi = useApi(`/my-jobs?date=${encodeURIComponent(selectedDate)}`, {
    real: REAL_STAFF_BOOKINGS,
    every: REAL_STAFF_BOOKINGS ? 15000 : 0, // a new job shows up on its own
  });

  const jobs = jobsApi.data || [];

  return (
    <Page
      title={t.myJobsTitle}
      subtitle={t.myJobsSub}
      actions={
        <>
          <Button kind="plain" onClick={toggleLang}>
            {t.langSwitch}
          </Button>
          <Button kind="plain" onClick={jobsApi.reload}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.refresh}</span>
          </Button>
        </>
      }
    >
      <div className="max-w-xs">
        <Input
          label={t.dateLabel}
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value || todayISO())}
        />
      </div>

      {jobsApi.loading ? <Loading /> : null}
      {jobsApi.error ? <ErrorBox error={jobsApi.error} onRetry={jobsApi.reload} /> : null}

      {!jobsApi.loading && !jobsApi.error && jobs.length === 0 ? (
        <Empty title={t.emptyTitle} text={t.emptyText} />
      ) : null}

      {!jobsApi.loading && !jobsApi.error && jobs.length > 0 ? (
        <div className="space-y-4">
          {jobs.map((job) => {
            const machines = (job.resources || [])
              .filter((r) => r.type !== 'operator')
              .map((r) => r.name)
              .join(', ');
            const isPrimary =
              job.status === 'scheduled' ||
              job.status === 'in_progress' ||
              job.status === 'finished';

            return (
              <article
                key={job.id}
                className="rounded-lg border border-line bg-card p-4 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold tabular-nums text-brand">
                      {job.starts_at ? time(job.starts_at) : '—'}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-ink">
                      {job.farmer?.name}
                    </h2>
                    <p className="text-base text-muted">
                      {fullAddress(job.address, job.village || job.farmer?.village, lang)} · {job.booking_no}
                    </p>
                  </div>
                  <Status value={job.status} label={t.statuses?.[job.status]} />
                </div>

                <dl className="mt-4 grid gap-2 border-t border-line pt-4 text-base sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">{t.machine}</dt>
                    <dd className="font-medium text-ink">
                      {machines || job.service?.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t.area}</dt>
                    <dd className="font-medium tabular-nums text-ink">
                      {job.field?.acres
                        ? `${number(job.field.acres, 2)} ${t.acreUnit}`
                        : job.days
                        ? `${job.days} ${t.dayUnit}`
                        : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <a
                    href={`tel:${job.farmer?.phone || ''}`}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-base font-medium text-ink transition-colors duration-150 hover:bg-page sm:flex-1"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>{t.call}</span>
                  </a>
                  <Link
                    to={`/app/my-jobs/${job.id}?date=${encodeURIComponent(selectedDate)}`}
                    className={`inline-flex min-h-12 items-center justify-center rounded-lg border px-4 text-base font-medium transition-colors duration-150 sm:flex-1 ${
                      isPrimary
                        ? 'border-brand bg-brand text-butter hover:bg-brand-deep'
                        : 'border-line bg-card text-ink hover:bg-page'
                    }`}
                  >
                    {actionLabel(job.status, t)}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </Page>
  );
}
