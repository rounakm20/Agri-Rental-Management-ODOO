import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCircle2 } from 'lucide-react';
import {
  Button,
  Card,
  ErrorBox,
  Input,
  Loading,
  TextArea,
  Select,
} from '../../components/index.js';
import { api } from '../../lib/api.js';
import { cleanPhone, date as formatDate, money, number, todayISO } from '../../lib/format.js';
import { useAuth } from '../../lib/auth.jsx';
import { useApi } from '../../lib/useApi.js';
import { AccountLink } from './AccountLink.jsx';
import { MachineArt, machineKind } from './MachineArt.jsx';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName, serviceUnitText, unitDisplayName } from './text.js';
import { useLang } from './useLang.js';

export function Rent() {
  const { lang, t, toggleLang } = useLang();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const fromUrl = (key) => searchParams.get(key) || ''; // filled by the price check on the landing page
  const preselectedServiceId = fromUrl('service');

  const servicesApi = useApi('/public/services');
  const unitsApi = useApi('/public/land-units');

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    service_id: preselectedServiceId,
    district: fromUrl('district'),
    unit: fromUrl('unit'),
    amount: fromUrl('amount'),
    village: '',
    crop: '',
    days: fromUrl('days') || '1',
    wanted_on: todayISO(),
    name: '',
    phone: '',
    note: '',
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const inFlightRef = useRef(false);

  // A logged-in farmer does not type these again, but can change them
  useEffect(() => {
    if (user?.role !== 'farmer') return;
    setForm((prev) => ({
      ...prev,
      name: prev.name || user.name,
      phone: prev.phone || user.phone,
      village: prev.village || user.village,
    }));
  }, [user]);

  // Sync preselected service once services load
  useEffect(() => {
    if (!servicesApi.data || servicesApi.data.length === 0) return;
    setForm((prev) => {
      if (prev.service_id) {
        const exists = servicesApi.data.some((s) => String(s.id) === String(prev.service_id));
        if (exists) return prev;
      }
      if (preselectedServiceId) {
        const match = servicesApi.data.find((s) => String(s.id) === String(preselectedServiceId));
        if (match) return { ...prev, service_id: String(match.id) };
      }
      return prev;
    });
  }, [servicesApi.data, preselectedServiceId]);

  // Default district / unit when lookup loads
  useEffect(() => {
    const list = unitsApi.data || [];
    if (list.length === 0) return;
    setForm((prev) => {
      const known = list.some((u) => u.district === prev.district);
      const nextDistrict = known ? prev.district : list[0].district;
      const unitsForDistrict = list.filter((u) => u.district === nextDistrict);
      const nextUnit = unitsForDistrict.some((u) => u.unit === prev.unit)
        ? prev.unit
        : unitsForDistrict[0]?.unit || '';
      if (nextDistrict === prev.district && nextUnit === prev.unit) return prev;
      return { ...prev, district: nextDistrict, unit: nextUnit };
    });
  }, [unitsApi.data]);

  const selectedService = useMemo(
    () => (servicesApi.data || []).find((s) => String(s.id) === String(form.service_id)) || null,
    [servicesApi.data, form.service_id]
  );

  const isTool = selectedService?.price_per === 'day';

  const districtOptions = useMemo(() => {
    const list = unitsApi.data || [];
    return [...new Set(list.map((u) => u.district))].map((d) => ({ value: d, label: d }));
  }, [unitsApi.data]);

  const unitOptions = useMemo(() => {
    const list = (unitsApi.data || []).filter((u) => u.district === form.district);
    return list.map((u) => ({ value: u.unit, label: unitDisplayName(u.unit, lang) }));
  }, [unitsApi.data, form.district, lang]);

  const liveAcres = useMemo(() => {
    if (isTool) return 0;
    const match = (unitsApi.data || []).find(
      (u) => u.district === form.district && u.unit === form.unit
    );
    const amt = Number(form.amount);
    if (!match || !Number.isFinite(amt) || amt <= 0) return 0;
    return Number((amt * match.acres_per_unit).toFixed(2));
  }, [unitsApi.data, form.district, form.unit, form.amount, isTool]);

  const estimateAmount = useMemo(() => {
    if (!selectedService) return null;
    if (selectedService.price_per === 'hour') return null;
    if (selectedService.price_per === 'day') {
      const d = Number(form.days);
      return Number.isFinite(d) && d > 0 ? Math.round(d * selectedService.price) : 0;
    }
    return Math.round(liveAcres * selectedService.price);
  }, [selectedService, form.days, liveAcres]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const validateStep = (targetStep) => {
    const nextErrors = {};
    if (targetStep === 1) {
      if (!selectedService) nextErrors.service_id = t.errSelectMachine;
    }
    if (targetStep === 2) {
      if (!form.village.trim()) nextErrors.village = t.errVillage;
      if (isTool) {
        const d = Number(form.days);
        if (!Number.isFinite(d) || d < 1) nextErrors.days = t.errDays;
      } else {
        if (!form.district) nextErrors.district = t.errDistrict;
        if (!form.unit) nextErrors.unit = t.errUnit;
        const a = Number(form.amount);
        if (!Number.isFinite(a) || a <= 0) nextErrors.amount = t.errAmount;
      }
    }
    if (targetStep === 3) {
      const minDate = todayISO();
      if (!form.wanted_on || form.wanted_on < minDate) {
        nextErrors.wanted_on = t.errDate;
      }
    }
    if (targetStep === 4) {
      if (!form.name.trim()) nextErrors.name = t.errName;
      const digits = cleanPhone(form.phone);
      if (!/^\d{10}$/.test(digits)) nextErrors.phone = t.errPhone;
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    setSubmitError(null);
    if (validateStep(step)) {
      setStep((s) => Math.min(5, s + 1));
    }
  };

  const handleSubmit = async () => {
    if (inFlightRef.current || submitting) return;
    for (const s of [1, 2, 3, 4]) {
      if (!validateStep(s)) {
        setStep(s);
        return;
      }
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const payload = isTool
      ? {
          name: form.name.trim(),
          phone: cleanPhone(form.phone),
          village: form.village.trim(),
          service_id: Number(form.service_id),
          wanted_on: form.wanted_on,
          days: Number(form.days),
          note: form.note.trim(),
        }
      : {
          name: form.name.trim(),
          phone: cleanPhone(form.phone),
          village: form.village.trim(),
          district: form.district,
          service_id: Number(form.service_id),
          amount: Number(form.amount),
          unit: form.unit,
          crop: form.crop.trim(),
          wanted_on: form.wanted_on,
          note: form.note.trim(),
        };

    try {
      const res = await api('POST', '/public/rent', payload);
      setConfirmation(res);
    } catch (err) {
      setSubmitError(err?.message || 'Could not send request. Please try again.');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const resetForNew = () => {
    setConfirmation(null);
    setStep(1);
    setErrors({});
    setSubmitError(null);
    setForm((prev) => ({
      ...prev,
      amount: '',
      crop: '',
      days: '1',
      wanted_on: todayISO(),
      note: '',
    }));
  };

  if (confirmation) {
    return (
      <div className="min-h-screen bg-page text-ink">
        <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton={false} />
        <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
          <Card>
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-good text-good">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-semibold text-ink">{t.bookingSentTitle}</h1>
              <div className="rounded-lg border border-line bg-page p-4">
                <p className="text-xs text-muted">{t.bookingSentNo}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                  {confirmation.booking_no}
                </p>
              </div>
              <p className="text-base text-ink">{t.bookingSentMsg}</p>
              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-center">
                <Link
                  to={`/track/${confirmation.track_token}`}
                  className="inline-flex min-h-12 items-center justify-center rounded-lg border border-brand bg-brand px-6 text-base font-medium text-butter transition-colors duration-150 hover:bg-brand-deep"
                >
                  {t.openTrack}
                </Link>
                <Button kind="plain" onClick={resetForNew}>
                  {t.bookAnother}
                </Button>
              </div>
              <AccountLink
                t={t}
                token={confirmation.track_token}
                details={{ name: form.name.trim(), phone: cleanPhone(form.phone), village: form.village.trim() }}
              />
            </div>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton={false} />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <Link to="/" className="text-sm font-medium text-brand hover:underline">
            {t.backHome}
          </Link>
          <h1 className="mt-2 font-display text-3xl leading-snug text-brand sm:text-4xl sm:leading-snug">{t.rentTitle}</h1>
          <p className="mt-1 text-base text-muted">{t.rentSub}</p>
        </div>

        {/* Simple step indicator */}
        <ol className="grid grid-cols-5 gap-2" aria-label="Booking steps">
          {t.steps.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <li
                key={label}
                className={`rounded-lg border px-2 py-2 text-center text-xs font-medium sm:text-sm ${
                  active
                    ? 'border-brand bg-brand text-butter'
                    : done
                    ? 'border-brand bg-card text-brand'
                    : 'border-line bg-card text-muted'
                }`}
              >
                <span className="tabular-nums">{num}</span>
                <span className="hidden sm:inline">. {label}</span>
              </li>
            );
          })}
        </ol>

        {servicesApi.loading || unitsApi.loading ? <Loading /> : null}
        {servicesApi.error ? (
          <ErrorBox error={servicesApi.error} onRetry={servicesApi.reload} />
        ) : null}
        {unitsApi.error ? (
          <ErrorBox error={unitsApi.error} onRetry={unitsApi.reload} />
        ) : null}

        {!servicesApi.loading && !unitsApi.loading && !servicesApi.error && !unitsApi.error ? (
          <Card
            title={`${t.stepLabel} ${step}: ${
              step === 1
                ? t.chooseMachine
                : step === 2
                ? isTool
                  ? t.toolDetails
                  : t.fieldDetails
                : step === 3
                ? t.chooseDate
                : step === 4
                ? t.contactDetails
                : t.reviewTitle
            }`}
          >
            <div className="space-y-4">
              {step === 1 ? (
                <div className="space-y-3">
                  {(servicesApi.data || []).map((service) => {
                    const selected = String(service.id) === String(form.service_id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setField('service_id', String(service.id))}
                        aria-pressed={selected}
                        className={`flex w-full min-h-20 cursor-pointer items-center gap-3 rounded-lg border-2 p-3 text-left transition-colors duration-150 sm:gap-4 sm:p-4 ${
                          selected
                            ? 'border-brand bg-butter'
                            : 'border-line bg-card hover:border-brand'
                        }`}
                      >
                        <MachineArt kind={machineKind(service)} className="w-20 shrink-0 sm:w-24" />
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-semibold text-ink">
                            {serviceDisplayName(service, lang)}
                          </p>
                          <p className="text-xs text-muted">
                            {service.price_per === 'day'
                              ? t.depositNote
                              : service.price_per === 'hour'
                              ? t.meterNote
                              : ''}
                          </p>
                        </div>
                        <p className="shrink-0 text-right text-base font-semibold tabular-nums text-ink">
                          {money(service.price)}
                          <span className="block text-xs font-normal text-muted">
                            / {serviceUnitText(service.price_per, lang)}
                          </span>
                        </p>
                      </button>
                    );
                  })}
                  {errors.service_id ? (
                    <p className="text-sm text-bad" role="alert">
                      {errors.service_id}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {step === 2 ? (
                isTool ? (
                  <div className="space-y-4">
                    <Input
                      label={t.village}
                      placeholder={t.villagePlaceholder}
                      value={form.village}
                      onChange={(e) => setField('village', e.target.value)}
                      error={errors.village}
                    />
                    <Input
                      label={t.days}
                      type="number"
                      min="1"
                      step="1"
                      value={form.days}
                      onChange={(e) => setField('days', e.target.value)}
                      error={errors.days}
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <Select
                      label={t.district}
                      value={form.district}
                      options={districtOptions}
                      onChange={(e) => {
                        const nextDistrict = e.target.value;
                        const firstUnit = (unitsApi.data || []).find(
                          (u) => u.district === nextDistrict
                        )?.unit;
                        setForm((prev) => ({
                          ...prev,
                          district: nextDistrict,
                          unit: firstUnit || '',
                        }));
                      }}
                      error={errors.district}
                    />
                    <Input
                      label={t.village}
                      placeholder={t.villagePlaceholder}
                      value={form.village}
                      onChange={(e) => setField('village', e.target.value)}
                      error={errors.village}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label={t.landAmount}
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.amount}
                        onChange={(e) => setField('amount', e.target.value)}
                        error={errors.amount}
                      />
                      <Select
                        label={t.landUnit}
                        value={form.unit}
                        options={unitOptions}
                        onChange={(e) => setField('unit', e.target.value)}
                        error={errors.unit}
                      />
                    </div>
                    <div className="rounded-lg border border-line bg-page p-4">
                      <p className="text-xs text-muted">{t.acresResult}</p>
                      <p className="text-2xl font-semibold tabular-nums text-ink">
                        {number(liveAcres, 2)}
                      </p>
                    </div>
                    <Input
                      label={t.crop}
                      placeholder={t.cropPlaceholder}
                      value={form.crop}
                      onChange={(e) => setField('crop', e.target.value)}
                    />
                  </div>
                )
              ) : null}

              {step === 3 ? (
                <Input
                  label={t.wantedOn}
                  type="date"
                  min={todayISO()}
                  value={form.wanted_on}
                  onChange={(e) => setField('wanted_on', e.target.value)}
                  hint={t.dateHint}
                  error={errors.wanted_on}
                />
              ) : null}

              {step === 4 ? (
                <div className="space-y-4">
                  <Input
                    label={t.name}
                    placeholder={t.namePlaceholder}
                    value={form.name}
                    onChange={(e) => setField('name', e.target.value)}
                    error={errors.name}
                  />
                  <Input
                    label={t.phone}
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    placeholder={t.phonePlaceholder}
                    value={form.phone}
                    onChange={(e) => setField('phone', e.target.value)}
                    error={errors.phone}
                  />
                  <TextArea
                    label={t.note}
                    placeholder={t.notePlaceholder}
                    value={form.note}
                    onChange={(e) => setField('note', e.target.value)}
                  />
                </div>
              ) : null}

              {step === 5 ? (
                <div className="space-y-4">
                  <dl className="divide-y divide-line rounded-lg border border-line bg-page text-base">
                    <div className="flex justify-between gap-4 p-3.5">
                      <dt className="text-muted">{t.trackService}</dt>
                      <dd className="text-right font-medium text-ink">
                        {serviceDisplayName(selectedService, lang)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 p-3.5">
                      <dt className="text-muted">{t.village}</dt>
                      <dd className="text-right font-medium text-ink">{form.village}</dd>
                    </div>
                    {isTool ? (
                      <div className="flex justify-between gap-4 p-3.5">
                        <dt className="text-muted">{t.days}</dt>
                        <dd className="text-right font-medium tabular-nums text-ink">{form.days}</dd>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between gap-4 p-3.5">
                          <dt className="text-muted">{t.district}</dt>
                          <dd className="text-right font-medium text-ink">{form.district}</dd>
                        </div>
                        <div className="flex justify-between gap-4 p-3.5">
                          <dt className="text-muted">{t.acresResult}</dt>
                          <dd className="text-right font-medium tabular-nums text-ink">
                            {number(liveAcres, 2)} ({form.amount} {unitDisplayName(form.unit, lang)})
                          </dd>
                        </div>
                        {form.crop ? (
                          <div className="flex justify-between gap-4 p-3.5">
                            <dt className="text-muted">{t.crop}</dt>
                            <dd className="text-right font-medium text-ink">{form.crop}</dd>
                          </div>
                        ) : null}
                      </>
                    )}
                    <div className="flex justify-between gap-4 p-3.5">
                      <dt className="text-muted">{t.wantedOn}</dt>
                      <dd className="text-right font-medium text-ink">
                        {formatDate(form.wanted_on, t.locale)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 p-3.5">
                      <dt className="text-muted">{t.name}</dt>
                      <dd className="text-right font-medium text-ink">{form.name}</dd>
                    </div>
                    <div className="flex justify-between gap-4 p-3.5">
                      <dt className="text-muted">{t.phone}</dt>
                      <dd className="text-right font-medium tabular-nums text-ink">
                        {cleanPhone(form.phone)}
                      </dd>
                    </div>
                    {form.note ? (
                      <div className="flex justify-between gap-4 p-3.5">
                        <dt className="text-muted">{t.note}</dt>
                        <dd className="text-right text-ink">{form.note}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="rounded-lg border border-brand bg-card p-4">
                    <p className="text-sm text-muted">{t.estimateLabel}</p>
                    {selectedService?.price_per === 'hour' ? (
                      <>
                        <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                          {money(selectedService.price)} / {serviceUnitText('hour', lang)}
                        </p>
                        <p className="mt-1 text-sm text-muted">{t.estimateHourlyHint}</p>
                      </>
                    ) : (
                      <>
                        <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                          {money(estimateAmount)}
                        </p>
                        {isTool ? (
                          <p className="mt-1 text-sm text-muted">{t.estimateDepositHint}</p>
                        ) : null}
                      </>
                    )}
                  </div>

                  {submitError ? <ErrorBox error={submitError} onRetry={handleSubmit} /> : null}
                </div>
              ) : null}

              {/* Navigation buttons */}
              <div className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:justify-between">
                {step > 1 ? (
                  <Button
                    kind="plain"
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                    disabled={submitting}
                  >
                    {t.back}
                  </Button>
                ) : (
                  <div />
                )}

                {step < 5 ? (
                  <Button kind="main" onClick={handleNext}>
                    {t.next}
                  </Button>
                ) : (
                  <Button kind="main" loading={submitting} onClick={handleSubmit}>
                    {t.submitRequest}
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
