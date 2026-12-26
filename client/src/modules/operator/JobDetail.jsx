import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertTriangle, Camera, Fuel, Phone } from 'lucide-react';
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Input,
  Loading,
  Page,
  Panel,
  Select,
  Status,
  TextArea,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { money, number, time, todayISO } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { shrinkPhoto } from './shrinkPhoto.js';
import { useOpLang } from './useOpLang.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

function loadDraft(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return { ...fallback, ...JSON.parse(raw) };
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function saveDraft(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function clearDraft(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function JobDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const jobDate = searchParams.get('date') || todayISO();
  const { t, toggleLang } = useOpLang();
  const toast = useToast();

  const draftKey = `dharti_op_draft_${id}`;
  const jobsApi = useApi(`/my-jobs?date=${encodeURIComponent(jobDate)}`, REAL);

  const job = useMemo(
    () => (jobsApi.data || []).find((j) => String(j.id) === String(id)) || null,
    [jobsApi.data, id]
  );

  const [draft, setDraft] = useState(() =>
    loadDraft(draftKey, {
      start_meter: '',
      end_meter: '',
      acres: '',
      stuck_hours: '0',
      stuck_reason: '',
      dispute_note: '',
    })
  );
  const [photoFile, setPhotoFile] = useState(null);
  const [showDispute, setShowDispute] = useState(false);
  const [formError, setFormError] = useState(null);
  const [pendingError, setPendingError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const lastActionRef = useRef(null);

  // Extra panels
  const [dieselOpen, setDieselOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [dieselForm, setDieselForm] = useState({ resource_id: '', litres: '', cost: '' });
  const [dieselError, setDieselError] = useState(null);
  const [dieselSaving, setDieselSaving] = useState(false);

  const [breakdownForm, setBreakdownForm] = useState({ resource_id: '', note: '' });
  const [breakdownError, setBreakdownError] = useState(null);
  const [breakdownSaving, setBreakdownSaving] = useState(false);

  // Persist typed values in localStorage so weak networks never lose work
  useEffect(() => {
    saveDraft(draftKey, draft);
  }, [draftKey, draft]);

  // Seed default acres from booking when entering finish step
  useEffect(() => {
    if (!job) return;
    setDraft((prev) => {
      if (prev.acres) return prev;
      if (job.field?.acres) return { ...prev, acres: String(job.field.acres) };
      return prev;
    });
    const firstMachine = (job.resources || []).find((r) => r.type !== 'operator');
    if (firstMachine) {
      setDieselForm((prev) =>
        prev.resource_id ? prev : { ...prev, resource_id: String(firstMachine.id) }
      );
      setBreakdownForm((prev) =>
        prev.resource_id ? prev : { ...prev, resource_id: String(firstMachine.id) }
      );
    }
  }, [job]);

  const machineOptions = useMemo(
    () =>
      (job?.resources || [])
        .filter((r) => r.type !== 'operator')
        .map((r) => ({ value: String(r.id), label: r.name })),
    [job]
  );

  const updateDraft = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setFormError(null);
  };

  const runAction = async (fn) => {
    lastActionRef.current = fn;
    setSubmitting(true);
    setPendingError(null);
    setFormError(null);
    try {
      await fn();
      lastActionRef.current = null;
    } catch (err) {
      // The step was already saved, for example when the reply got lost. Show where the job is now.
      if (err?.status === 409) {
        toast(t.alreadySaved, 'warn');
        await jobsApi.reload();
        return;
      }
      setPendingError(err?.message || 'Network error. Your values are saved on this phone.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStart = () => {
    const startMeter = Number(draft.start_meter);
    if (!draft.start_meter.toString().trim() || !Number.isFinite(startMeter) || startMeter < 0) {
      setFormError(t.errStartMeter);
      return;
    }
    runAction(async () => {
      await api('POST', `/jobs/${job.id}/start`, { start_meter: startMeter }, REAL);
      toast(t.jobStarted);
      await jobsApi.reload();
    });
  };

  const handleFinish = () => {
    const startMeter = Number(job?.job?.start_meter ?? 0);
    const endMeter = Number(draft.end_meter);
    const acres = Number(draft.acres);
    const stuckHours = Number(draft.stuck_hours || 0);
    const stuckReason = String(draft.stuck_reason || '').trim();

    if (!draft.end_meter.toString().trim() || !Number.isFinite(endMeter) || endMeter < startMeter) {
      setFormError(t.errEndMeter);
      return;
    }
    if (!Number.isFinite(acres) || acres <= 0) {
      setFormError(t.errAcres);
      return;
    }
    if (!Number.isFinite(stuckHours) || stuckHours < 0) {
      setFormError(t.errStuckHours);
      return;
    }
    if (stuckHours > 0 && !stuckReason) {
      setFormError(t.errStuckReason);
      return;
    }

    runAction(async () => {
      const fd = new FormData();
      fd.append('end_meter', String(endMeter));
      fd.append('acres', String(acres));
      fd.append('stuck_hours', String(stuckHours));
      fd.append('stuck_reason', stuckReason);
      if (photoFile) {
        fd.append('photo', await shrinkPhoto(photoFile));
      }
      await api('POST', `/jobs/${job.id}/finish`, fd, REAL);
      toast(t.jobFinished);
      await jobsApi.reload();
    });
  };

  const handleConfirm = (agreed) => {
    const note = String(draft.dispute_note || '').trim();
    if (!agreed && !note) {
      setFormError(t.errDisputeNote);
      return;
    }
    runAction(async () => {
      await api('POST', `/jobs/${job.id}/confirm`, { agreed, note }, REAL);
      clearDraft(draftKey);
      toast(agreed ? t.jobConfirmed : t.jobDisputed, agreed ? 'good' : 'warn');
      await jobsApi.reload();
    });
  };

  const handleSaveDiesel = async (e) => {
    e.preventDefault();
    const litres = Number(dieselForm.litres);
    const cost = Number(dieselForm.cost);
    if (!dieselForm.resource_id) return setDieselError(t.errMachine);
    if (!Number.isFinite(litres) || litres <= 0) return setDieselError(t.errLitres);
    if (!Number.isFinite(cost) || cost <= 0) return setDieselError(t.errCost);

    setDieselSaving(true);
    setDieselError(null);
    try {
      await api('POST', '/diesel', {
        resource_id: Number(dieselForm.resource_id),
        booking_id: job.id,
        litres,
        cost,
      });
      toast(t.dieselSaved);
      setDieselForm((prev) => ({ ...prev, litres: '', cost: '' }));
      setDieselOpen(false);
    } catch (err) {
      setDieselError(err?.message || 'Could not save diesel entry');
    } finally {
      setDieselSaving(false);
    }
  };

  const handleSaveBreakdown = async (e) => {
    e.preventDefault();
    const note = breakdownForm.note.trim();
    if (!breakdownForm.resource_id) return setBreakdownError(t.errMachine);
    if (!note) return setBreakdownError(t.errBreakdownNote);

    setBreakdownSaving(true);
    setBreakdownError(null);
    try {
      await api('POST', '/breakdowns', {
        resource_id: Number(breakdownForm.resource_id),
        booking_id: job.id,
        note,
      });
      toast(t.breakdownSaved, 'warn');
      setBreakdownForm((prev) => ({ ...prev, note: '' }));
      setBreakdownOpen(false);
    } catch (err) {
      setBreakdownError(err?.message || 'Could not report breakdown');
    } finally {
      setBreakdownSaving(false);
    }
  };

  const totalHours = useMemo(() => {
    if (!job?.job || job.job.end_meter === null || job.job.start_meter === null) return 0;
    return Math.max(0, Number((job.job.end_meter - job.job.start_meter).toFixed(2)));
  }, [job]);

  const billableHours = useMemo(() => {
    const stuck = Number(job?.job?.stuck_hours || 0);
    return Math.max(0, Number((totalHours - stuck).toFixed(2)));
  }, [totalHours, job]);

  const farmerAgreed = job?.status === 'finished' && Boolean(job.job?.farmer_confirmed);

  return (
    <Page
      title={job ? `${job.farmer?.name} · ${job.booking_no}` : t.myJobsTitle}
      subtitle={job ? `${job.farmer?.village} · ${job.service?.name}` : undefined}
      actions={
        <>
          <Link
            to="/app/my-jobs"
            className="inline-flex min-h-12 md:min-h-10 items-center justify-center rounded-lg border border-line bg-card px-4 text-base md:text-sm font-medium text-ink hover:bg-page"
          >
            {t.backToJobs}
          </Link>
          <Button kind="plain" onClick={toggleLang}>
            {t.langSwitch}
          </Button>
        </>
      }
    >
      {jobsApi.loading ? <Loading /> : null}
      {jobsApi.error ? <ErrorBox error={jobsApi.error} onRetry={jobsApi.reload} /> : null}

      {!jobsApi.loading && !jobsApi.error && !job ? (
        <Empty title={t.jobNotFound} text={t.jobNotFoundText} />
      ) : null}

      {!jobsApi.loading && !jobsApi.error && job ? (
        <div className="space-y-6">
          {/* Summary header */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <Status value={job.status} label={t.statuses?.[job.status]} />
                <p className="text-base text-muted">
                  {job.starts_at ? time(job.starts_at) : '—'} · {job.farmer?.village}
                </p>
              </div>
              <a
                href={`tel:${job.farmer?.phone || ''}`}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-base font-medium text-ink transition-colors duration-150 hover:bg-page"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>{t.call}</span>
              </a>
            </div>
          </Card>

          {/* Weak network retry banner */}
          {pendingError ? (
            <div className="space-y-2 rounded-lg border border-bad bg-card p-4" role="alert">
              <p className="text-base font-medium text-bad">{pendingError}</p>
              <p className="text-sm text-muted">{t.draftSavedNotice}</p>
              <Button
                kind="plain"
                loading={submitting}
                onClick={() => lastActionRef.current && runAction(lastActionRef.current)}
              >
                {t.retryBtn}
              </Button>
            </div>
          ) : null}

          {/* Step 1: Start */}
          {job.status === 'scheduled' ? (
            <Card title={t.stepStartTitle}>
              <div className="space-y-4">
                <Input
                  label={t.startMeter}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={draft.start_meter}
                  onChange={(e) => updateDraft('start_meter', e.target.value)}
                  error={formError}
                />
                <Button kind="main" loading={submitting} onClick={handleStart} className="w-full">
                  {t.startBtn}
                </Button>
              </div>
            </Card>
          ) : null}

          {/* Step 2: Finish */}
          {job.status === 'in_progress' ? (
            <Card title={t.stepFinishTitle}>
              <div className="space-y-4">
                <div className="rounded-lg border border-line bg-page p-3 text-base">
                  <span className="text-muted">{t.startMeter}: </span>
                  <span className="font-semibold tabular-nums text-ink">
                    {job.job?.start_meter ?? '—'}
                  </span>
                </div>

                <Input
                  label={t.endMeter}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={draft.end_meter}
                  onChange={(e) => updateDraft('end_meter', e.target.value)}
                />
                <Input
                  label={t.acresDone}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={draft.acres}
                  onChange={(e) => updateDraft('acres', e.target.value)}
                />
                <Input
                  label={t.stuckHours}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  value={draft.stuck_hours}
                  onChange={(e) => updateDraft('stuck_hours', e.target.value)}
                />
                <TextArea
                  label={t.stuckReason}
                  hint={t.stuckReasonHint}
                  value={draft.stuck_reason}
                  onChange={(e) => updateDraft('stuck_reason', e.target.value)}
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="job-photo"
                    className="block text-sm font-medium text-ink"
                  >
                    {t.photoLabel}
                  </label>
                  <label
                    htmlFor="job-photo"
                    className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 py-3 text-base font-medium text-ink transition-colors duration-150 hover:bg-page"
                  >
                    <Camera className="h-5 w-5 text-brand" aria-hidden="true" />
                    <span>{photoFile ? `${t.photoSelected}: ${photoFile.name}` : t.photoLabel}</span>
                  </label>
                  <input
                    id="job-photo"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  />
                  <p className="text-xs text-muted">{t.photoHint}</p>
                </div>

                {formError ? (
                  <p className="text-sm text-bad" role="alert">
                    {formError}
                  </p>
                ) : null}

                <Button kind="main" loading={submitting} onClick={handleFinish} className="w-full">
                  {t.finishBtn}
                </Button>
              </div>
            </Card>
          ) : null}

          {/* Step 3: Farmer check */}
          {job.status === 'finished' && !farmerAgreed ? (
            <Card title={t.stepCheckTitle}>
              <div className="space-y-5">
                <p className="text-base text-muted">{t.farmerPrompt}</p>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-line bg-page p-4">
                    <p className="text-xs text-muted">{t.billableHoursLabel}</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">
                      {number(billableHours, 2)}
                    </p>
                    {Number(job.job?.stuck_hours || 0) > 0 ? (
                      <p className="mt-1 text-xs text-muted">
                        {t.stuckLabel}: {number(job.job.stuck_hours, 2)} {t.hourUnit}
                      </p>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-line bg-page p-4">
                    <p className="text-xs text-muted">{t.acresDone}</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">
                      {number(job.job?.acres, 2)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-brand bg-card p-4">
                    <p className="text-xs text-muted">{t.amountLabel}</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">
                      {money(job.job?.amount)}
                    </p>
                  </div>
                </div>

                {!showDispute ? (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button
                      kind="main"
                      loading={submitting}
                      onClick={() => handleConfirm(true)}
                      className="flex-1"
                    >
                      {t.agreeBtn}
                    </Button>
                    <Button
                      kind="danger"
                      disabled={submitting}
                      onClick={() => {
                        setShowDispute(true);
                        setFormError(null);
                      }}
                      className="flex-1"
                    >
                      {t.disagreeBtn}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4 border-t border-line pt-4">
                    <TextArea
                      label={t.disputeReasonLabel}
                      placeholder={t.disputePlaceholder}
                      value={draft.dispute_note}
                      onChange={(e) => updateDraft('dispute_note', e.target.value)}
                      error={formError}
                    />
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Button
                        kind="danger"
                        loading={submitting}
                        onClick={() => handleConfirm(false)}
                        className="flex-1"
                      >
                        {t.sendDisputeBtn}
                      </Button>
                      <Button
                        kind="plain"
                        disabled={submitting}
                        onClick={() => {
                          setShowDispute(false);
                          setFormError(null);
                        }}
                      >
                        {t.cancelBtn}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ) : null}

          {/* Completed / disputed summary */}
          {farmerAgreed || job.status === 'billed' || job.status === 'disputed' ? (
            <Card title={t.stepDoneTitle}>
              <div className="space-y-4">
                <p
                  className={`text-base font-medium ${
                    job.status === 'disputed' ? 'text-bad' : 'text-good'
                  }`}
                >
                  {farmerAgreed ? t.confirmedMsg : job.status === 'billed' ? t.billedMsg : t.disputedMsg}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-line bg-page p-4">
                    <p className="text-xs text-muted">{t.billableHoursLabel}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                      {number(billableHours, 2)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-page p-4">
                    <p className="text-xs text-muted">{t.acresDone}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                      {number(job.job?.acres, 2)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-page p-4">
                    <p className="text-xs text-muted">{t.amountLabel}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                      {money(job.job?.amount)}
                    </p>
                  </div>
                </div>
                {job.status === 'disputed' && job.job?.dispute_note ? (
                  <p className="rounded-lg border border-bad bg-page p-3 text-base text-ink">
                    {job.job.dispute_note}
                  </p>
                ) : null}
                {REAL_STAFF_BOOKINGS && job.job?.photo_url ? (
                  <img src={job.job.photo_url} alt={t.photoAlt} className="w-full rounded-lg border border-line" />
                ) : null}
              </div>
            </Card>
          ) : null}

          {/* Diesel and breakdowns are still demo only, so not shown with real jobs */}
          <div className={REAL_STAFF_BOOKINGS ? 'hidden' : 'grid gap-3 sm:grid-cols-2'}>
            <Button kind="plain" onClick={() => setDieselOpen(true)}>
              <Fuel className="h-4 w-4" aria-hidden="true" />
              <span>{t.addDiesel}</span>
            </Button>
            <Button kind="plain" onClick={() => setBreakdownOpen(true)}>
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>{t.reportBreakdown}</span>
            </Button>
          </div>

          {/* Diesel Panel */}
          <Panel open={dieselOpen} title={t.addDiesel} onClose={() => setDieselOpen(false)}>
            <form onSubmit={handleSaveDiesel} className="space-y-4">
              <Select
                label={t.selectMachine}
                options={machineOptions}
                value={dieselForm.resource_id}
                onChange={(e) => setDieselForm((p) => ({ ...p, resource_id: e.target.value }))}
              />
              <Input
                label={t.litres}
                type="number"
                inputMode="decimal"
                step="0.1"
                value={dieselForm.litres}
                onChange={(e) => setDieselForm((p) => ({ ...p, litres: e.target.value }))}
              />
              <Input
                label={t.cost}
                type="number"
                inputMode="numeric"
                step="1"
                value={dieselForm.cost}
                onChange={(e) => setDieselForm((p) => ({ ...p, cost: e.target.value }))}
              />
              {dieselError ? <ErrorBox error={dieselError} /> : null}
              <Button kind="main" type="submit" loading={dieselSaving} className="w-full">
                {t.saveDiesel}
              </Button>
            </form>
          </Panel>

          {/* Breakdown Panel */}
          <Panel
            open={breakdownOpen}
            title={t.reportBreakdown}
            onClose={() => setBreakdownOpen(false)}
          >
            <form onSubmit={handleSaveBreakdown} className="space-y-4">
              <Select
                label={t.selectMachine}
                options={machineOptions}
                value={breakdownForm.resource_id}
                onChange={(e) => setBreakdownForm((p) => ({ ...p, resource_id: e.target.value }))}
              />
              <TextArea
                label={t.breakdownNote}
                placeholder={t.breakdownPlaceholder}
                value={breakdownForm.note}
                onChange={(e) => setBreakdownForm((p) => ({ ...p, note: e.target.value }))}
              />
              {breakdownError ? <ErrorBox error={breakdownError} /> : null}
              <Button kind="danger" type="submit" loading={breakdownSaving} className="w-full">
                {t.sendBreakdown}
              </Button>
            </form>
          </Panel>
        </div>
      ) : null}
    </Page>
  );
}
