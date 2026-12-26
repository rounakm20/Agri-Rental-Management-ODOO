import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCircle2 } from 'lucide-react';
import { Button, Card, ErrorBox, Input, Loading, Select, TextArea } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { estimate } from '../../lib/estimate.js';
import { cleanPhone, date as formatDate, fullAddress, money, number, todayISO } from '../../lib/format.js';
import {
  DAYS_MAX, HOURS_MAX, LINE_MAX, NAME_MAX, PLACE_MAX, isName, isPhone, isPincode, isPlace, isWhole, typedDigits, typedName, typedPhone,
} from '../../lib/limits.js';
import { useApi } from '../../lib/useApi.js';
import { AccountLink } from './AccountLink.jsx';
import { PublicHeader } from './PublicHeader.jsx';
import { RentItems } from './RentItems.jsx';
import { SlipBill } from './SlipBill.jsx';
import { serviceDisplayName, serviceUnitText, unitDisplayName } from './text.js';
import { useLang } from './useLang.js';

const MAX_ITEMS = 10; // as on the server
const LAST_STEP = 5;

function SummaryRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 p-3.5">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

export function Rent() {
  const { lang, t, toggleLang } = useLang();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const fromUrl = (key) => searchParams.get(key) || ''; // filled by the price check on the landing page

  const servicesApi = useApi('/public/services');
  const unitsApi = useApi('/public/land-units');
  const toolsApi = useApi('/public/tools');
  const isFarmer = user?.role === 'farmer';
  const mineApi = useApi(isFarmer ? '/my/bookings' : null);

  const [step, setStep] = useState(1);
  const [machines, setMachines] = useState({}); // service id: expected hours, may be empty
  const [tools, setTools] = useState({}); // tool name: how many
  const [form, setForm] = useState({
    district: fromUrl('district'),
    unit: fromUrl('unit'),
    amount: fromUrl('amount'),
    tehsil: '',
    village: '',
    pincode: '',
    address_line: '',
    crop: '',
    time_unit: 'days',
    time: fromUrl('days') || '1',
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
    if (!isFarmer) return;
    const last = mineApi.data?.find((b) => b.address?.pincode);
    setForm((prev) => ({
      ...prev,
      name: prev.name || user.name,
      phone: prev.phone || user.phone,
      village: prev.village || last?.village || user.village,
      ...(last && !prev.pincode && !prev.tehsil
        ? { tehsil: last.address.tehsil, pincode: last.address.pincode, address_line: prev.address_line || last.address.address_line }
        : null),
    }));
  }, [isFarmer, user, mineApi.data]);

  const services = useMemo(() => servicesApi.data || [], [servicesApi.data]);
  const units = useMemo(() => unitsApi.data || [], [unitsApi.data]);
  const toolService = services.find((s) => s.price_per === 'day');
  const wantedService = services.find((s) => String(s.id) === fromUrl('service'));

  // The machine chosen on the landing page is already ticked
  const wantedId = wantedService && wantedService.price_per !== 'day' ? wantedService.id : null;
  useEffect(() => {
    if (wantedId) setMachines((prev) => (wantedId in prev ? prev : { ...prev, [wantedId]: '' }));
  }, [wantedId]);

  // Start on a known district and unit
  useEffect(() => {
    if (units.length === 0) return;
    setForm((prev) => {
      const district = units.some((u) => u.district === prev.district) ? prev.district : units[0].district;
      const own = units.filter((u) => u.district === district);
      const unit = own.some((u) => u.unit === prev.unit) ? prev.unit : own[0].unit;
      return district === prev.district && unit === prev.unit ? prev : { ...prev, district, unit };
    });
  }, [units]);

  const chosenMachines = services.filter((s) => s.id in machines);
  const chosenTools = Object.entries(tools).filter(([, count]) => count > 0);
  const itemCount = chosenMachines.length + chosenTools.reduce((sum, [, count]) => sum + count, 0);
  const needsLand = chosenMachines.length > 0;
  const hasTools = chosenTools.length > 0;
  const byHour = form.time_unit === 'hours' && Boolean(toolService?.hour_price);
  const toolTime = byHour ? { hours: Number(form.time) } : { days: Number(form.time) };

  const districtOptions = [...new Set(units.map((u) => u.district))].map((d) => ({ value: d, label: d }));
  const unitOptions = units
    .filter((u) => u.district === form.district)
    .map((u) => ({ value: u.unit, label: unitDisplayName(u.unit, lang) }));
  const unitSize = units.find((u) => u.district === form.district && u.unit === form.unit)?.acres_per_unit || 0;
  const acres = Number((Math.max(0, Number(form.amount) || 0) * unitSize).toFixed(2));

  // What each line will cost, for the last step
  const lines = [
    ...chosenMachines.map((s) => ({
      key: s.id, name: serviceDisplayName(s, lang), count: 1, ...estimate({ ...s, acres, hours: Number(machines[s.id]) || null }),
    })),
    ...chosenTools.map(([name, count]) => {
      const one = estimate({ ...toolService, ...toolTime });
      return { key: name, name: count > 1 ? `${name} × ${count}` : name, count, ...one, amount: one.amount * count };
    }),
  ];
  const total = lines.reduce((sum, l) => sum + (l.amount || 0), 0);
  const someByMeter = lines.some((l) => l.amount === null);
  const toolCount = chosenTools.reduce((sum, [, count]) => sum + count, 0);

  const clearError = (key) => setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  };
  const bind = (key, clean = (v) => v) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => setField(key, clean(e.target.value)),
  });

  const toggleMachine = (id) => {
    clearError('items');
    setMachines((prev) => {
      const { [id]: _old, ...rest } = prev;
      return id in prev ? rest : { ...prev, [id]: '' };
    });
  };
  const setTool = (name, count) => {
    clearError('items');
    setTools((prev) => ({ ...prev, [name]: Math.max(0, count) }));
  };

  const findErrors = (n) => {
    const found = {};
    if (n === 1) {
      if (itemCount === 0) found.items = t.errSelectMachine;
      else if (itemCount > MAX_ITEMS) found.items = t.errTooManyItems;
      else if (Object.entries(machines).some(([id, h]) => services.some((s) => String(s.id) === id && s.price_per === 'hour') && h !== '' && !isWhole(h, HOURS_MAX))) {
        found.items = t.errHours;
      }
    }
    if (n === 2) {
      if (!form.district) found.district = t.errDistrict;
      if (!isPlace(form.tehsil.trim())) found.tehsil = t.errTehsil;
      if (!isPlace(form.village.trim())) found.village = t.errVillage;
      if (!isPincode(form.pincode)) found.pincode = t.errPincode;
      if (needsLand) {
        if (!form.unit) found.unit = t.errUnit;
        if (!(Number(form.amount) >= 0.01 && Number(form.amount) <= 10000)) found.amount = t.errAmount;
      }
      if (hasTools && !isWhole(form.time, byHour ? HOURS_MAX : DAYS_MAX)) found.time = byHour ? t.errHours : t.errDays;
    }
    if (n === 3 && (!form.wanted_on || form.wanted_on < todayISO())) found.wanted_on = t.errDate;
    if (n === 4) {
      if (!isName(form.name.trim())) found.name = t.errName;
      if (!isPhone(cleanPhone(form.phone))) found.phone = t.errPhone;
    }
    return found;
  };

  // Back is always possible. Forward stops at the first step that is not filled in yet.
  const goTo = (target) => {
    setSubmitError(null);
    for (let n = step; n < target; n++) {
      const found = findErrors(n);
      if (Object.keys(found).length > 0) {
        setErrors(found);
        setStep(n);
        return false;
      }
    }
    setErrors({});
    setStep(target);
    return true;
  };

  const handleSubmit = async () => {
    if (inFlightRef.current) return;
    for (let n = 1; n < LAST_STEP; n++) {
      const found = findErrors(n);
      if (Object.keys(found).length > 0) {
        setErrors(found);
        setStep(n);
        return;
      }
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await api('POST', '/public/rent', {
        name: form.name.trim(),
        phone: cleanPhone(form.phone),
        village: form.village.trim(),
        tehsil: form.tehsil.trim(),
        district: form.district,
        pincode: form.pincode,
        address_line: form.address_line.trim(),
        wanted_on: form.wanted_on,
        note: form.note.trim(),
        ...(needsLand ? { unit: form.unit, amount: Number(form.amount), crop: form.crop.trim() } : null),
        items: [
          ...chosenMachines.map((s) => ({
            service_id: s.id,
            ...(s.price_per === 'hour' && machines[s.id] ? { hours: Number(machines[s.id]) } : null),
          })),
          ...chosenTools.map(([tool_name, quantity]) => ({ service_id: toolService.id, tool_name, quantity, ...toolTime })),
        ],
      });
      setConfirmation(res);
      window.scrollTo(0, 0);
    } catch (err) {
      setSubmitError(err?.message || t.errSend);
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const resetForNew = () => {
    setConfirmation(null);
    setStep(1);
    setErrors({});
    setMachines({});
    setTools({});
    setForm((prev) => ({ ...prev, amount: '', crop: '', time: '1', wanted_on: todayISO(), note: '' }));
  };

  if (confirmation) {
    return (
      <div className="min-h-screen bg-page text-ink">
        <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton={false} />
        <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
          <div className="no-print space-y-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-good text-good">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-semibold text-ink">{t.bookingSentTitle}</h1>
            <p className="text-base text-ink">{t.bookingSentMsg}</p>
          </div>

          <SlipBill token={confirmation.track_token} lang={lang} t={t} />

          <Card title={t.openTrack} className="no-print">
            <ul className="space-y-2">
              {confirmation.bookings.map((b) => (
                <li key={b.track_token}>
                  <Link
                    to={`/track/${b.track_token}`}
                    className="flex min-h-12 items-center justify-between rounded-lg border border-line px-4 text-base font-semibold tabular-nums text-brand hover:border-brand"
                  >
                    {b.booking_no}
                    <span className="text-sm font-medium underline underline-offset-4">{t.trackThis}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <div className="no-print space-y-4">
            <Button className="w-full" onClick={resetForNew}>{t.bookAnother}</Button>
            <AccountLink
              t={t}
              token={confirmation.track_token}
              details={{ name: form.name.trim(), phone: cleanPhone(form.phone), village: form.village.trim() }}
            />
          </div>
        </main>
      </div>
    );
  }

  const failed = [servicesApi, unitsApi].find((a) => a.error);
  const loading = servicesApi.loading || unitsApi.loading;
  const titles = [t.chooseMachine, t.addressDetails, t.chooseDate, t.contactDetails, t.reviewTitle];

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

        {/* Every step can be opened from here */}
        <ol className="grid grid-cols-5 gap-1.5 sm:gap-2" aria-label={t.rentTitle}>
          {t.steps.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            return (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => goTo(num)}
                  disabled={loading || Boolean(failed) || submitting}
                  aria-current={active ? 'step' : undefined}
                  className={`flex min-h-14 w-full cursor-pointer flex-col items-center justify-center rounded-lg border px-1 text-xs font-medium transition-colors duration-150 disabled:cursor-default sm:text-sm ${
                    active
                      ? 'border-brand bg-brand text-butter'
                      : num < step
                      ? 'border-brand bg-card text-brand hover:bg-butter'
                      : 'border-line bg-card text-muted hover:border-brand hover:text-brand'
                  }`}
                >
                  <span className="text-base font-semibold tabular-nums">{num}</span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        {loading ? <Loading text={t.loading} /> : null}
        {failed ? <ErrorBox error={failed.error} onRetry={failed.reload} retryLabel={t.tryAgain} /> : null}

        {!loading && !failed ? (
          <Card title={`${t.stepLabel} ${step}: ${titles[step - 1]}`}>
            <div className="space-y-4">
              {step === 1 ? (
                <>
                  <RentItems
                    services={services}
                    toolsApi={toolsApi}
                    machines={machines}
                    tools={tools}
                    onMachine={toggleMachine}
                    onHours={(id, h) => {
                      clearError('items');
                      setMachines((prev) => ({ ...prev, [id]: h }));
                    }}
                    onTool={setTool}
                    startOpen={hasTools || wantedService?.price_per === 'day'}
                    lang={lang}
                    t={t}
                  />
                  {errors.items ? <p className="text-base text-bad" role="alert">{errors.items}</p> : null}
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Select
                      label={t.district}
                      options={districtOptions}
                      value={form.district}
                      error={errors.district}
                      onChange={(e) => {
                        const district = e.target.value;
                        const own = units.filter((u) => u.district === district);
                        setForm((prev) => ({
                          ...prev, district, unit: own.some((u) => u.unit === prev.unit) ? prev.unit : own[0]?.unit || '',
                        }));
                      }}
                    />
                    <Input label={t.tehsil} maxLength={PLACE_MAX} placeholder={t.tehsilPlaceholder} {...bind('tehsil')} />
                    <Input label={t.village} maxLength={PLACE_MAX} placeholder={t.villagePlaceholder} {...bind('village')} />
                    <Input
                      label={t.pincode}
                      inputMode="numeric"
                      autoComplete="postal-code"
                      placeholder={t.pincodePlaceholder}
                      {...bind('pincode', (v) => typedDigits(v, 6))}
                    />
                  </div>
                  <Input label={t.addressLine} maxLength={LINE_MAX} placeholder={t.addressLinePlaceholder} {...bind('address_line')} />

                  {needsLand ? (
                    <div className="space-y-4 border-t border-line pt-4">
                      <h3 className="text-base font-semibold text-ink">{t.fieldDetails}</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <Input label={t.landAmount} type="number" inputMode="decimal" min="0" max="10000" step="0.1" {...bind('amount')} />
                        <Select label={t.landUnit} options={unitOptions} {...bind('unit')} />
                      </div>
                      <div className="rounded-lg border border-line bg-page p-4">
                        <p className="text-xs text-muted">{t.acresResult}</p>
                        <p className="text-2xl font-semibold tabular-nums text-ink">{number(acres, 2)}</p>
                      </div>
                      <Input label={t.crop} maxLength={100} placeholder={t.cropPlaceholder} {...bind('crop')} />
                    </div>
                  ) : null}

                  {hasTools ? (
                    <div className="space-y-4 border-t border-line pt-4">
                      <h3 className="text-base font-semibold text-ink">{t.toolTime}</h3>
                      {toolService.hour_price ? (
                        <div className="grid grid-cols-2 gap-2">
                          {[['hours', t.forHours, toolService.hour_price, t.unitHour], ['days', t.forDays, toolService.price, t.unitDay]].map(
                            ([value, label, price, unit]) => (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={form.time_unit === value}
                                onClick={() => setField('time_unit', value)}
                                className={`min-h-14 cursor-pointer rounded-lg border-2 px-2 text-base font-semibold transition-colors duration-150 ${
                                  form.time_unit === value ? 'border-brand bg-butter text-brand' : 'border-line bg-card text-ink hover:border-brand'
                                }`}
                              >
                                {label}
                                <span className="block text-sm font-normal text-muted">{money(price)} / {unit}</span>
                              </button>
                            )
                          )}
                        </div>
                      ) : null}
                      <Input
                        label={byHour ? t.hours : t.days}
                        hint={byHour ? t.hoursHint : undefined}
                        inputMode="numeric"
                        {...bind('time', (v) => typedDigits(v, byHour ? 2 : 3))}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}

              {step === 3 ? (
                <Input label={t.wantedOn} type="date" min={todayISO()} hint={t.dateHint} {...bind('wanted_on')} />
              ) : null}

              {step === 4 ? (
                <>
                  <Input label={t.name} autoComplete="name" maxLength={NAME_MAX} placeholder={t.namePlaceholder} hint={t.nameHint} {...bind('name', typedName)} />
                  <Input label={t.phone} type="tel" inputMode="numeric" autoComplete="tel" placeholder={t.phonePlaceholder} {...bind('phone', typedPhone)} />
                  <TextArea label={t.note} maxLength={500} placeholder={t.notePlaceholder} {...bind('note')} />
                </>
              ) : null}

              {step === 5 ? (
                <>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {lines.map((l) => (
                      <li key={l.key} className="flex items-start justify-between gap-3 p-3.5">
                        <div className="min-w-0">
                          <p className="text-base font-semibold break-words text-ink">{l.name}</p>
                          <p className="text-sm tabular-nums text-muted">
                            {l.quantity
                              ? `${number(l.quantity)} ${serviceUnitText(l.unit, lang)} × ${money(l.rate)}`
                              : `${money(l.rate)} / ${serviceUnitText(l.unit, lang)}`}
                          </p>
                        </div>
                        <p className="shrink-0 text-base font-semibold tabular-nums text-ink">
                          {l.amount === null ? t.byMeter : money(l.amount)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <div className="rounded-lg border border-brand bg-card p-4">
                    <p className="text-sm text-muted">{t.estimateLabel}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                      {total > 0 ? `${money(total)}${someByMeter ? ' +' : ''}` : t.byMeter}
                    </p>
                    {chosenMachines.some((s) => s.price_per === 'hour') ? <p className="mt-1 text-sm text-muted">{t.estimateHourlyHint}</p> : null}
                    {toolCount > 0 ? (
                      <p className="mt-1 text-sm tabular-nums text-muted">{t.slipDeposit}: {money(toolCount * 1000)}</p>
                    ) : null}
                  </div>
                  <dl className="divide-y divide-line rounded-lg border border-line bg-page text-base">
                    <SummaryRow label={t.wantedOn}>{formatDate(form.wanted_on, t.locale)}</SummaryRow>
                    <SummaryRow label={t.name}>{form.name}</SummaryRow>
                    <SummaryRow label={t.phoneShort}>{cleanPhone(form.phone)}</SummaryRow>
                    <SummaryRow label={t.address}>{fullAddress(form, form.village, lang)}</SummaryRow>
                    {needsLand ? (
                      <SummaryRow label={t.trackArea}>
                        {number(acres, 2)} {t.unitAcre} ({form.amount} {unitDisplayName(form.unit, lang)})
                      </SummaryRow>
                    ) : null}
                    {needsLand && form.crop ? <SummaryRow label={t.crop}>{form.crop}</SummaryRow> : null}
                    {form.note ? <SummaryRow label={t.note}>{form.note}</SummaryRow> : null}
                  </dl>
                  {submitError ? <ErrorBox error={submitError} onRetry={handleSubmit} retryLabel={t.tryAgain} /> : null}
                </>
              ) : null}

              <div className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:justify-between">
                {step > 1 ? <Button onClick={() => goTo(step - 1)} disabled={submitting}>{t.back}</Button> : <div />}
                {step < LAST_STEP ? (
                  <Button kind="main" onClick={() => goTo(step + 1)}>{t.next}</Button>
                ) : (
                  <Button kind="main" loading={submitting} onClick={handleSubmit}>{t.submitRequest}</Button>
                )}
              </div>
            </div>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
