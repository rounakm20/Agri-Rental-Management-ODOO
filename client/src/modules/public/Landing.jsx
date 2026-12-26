import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, ChevronDown, Phone } from 'lucide-react';
import { ErrorBox, Input, Loading, Select } from '../../components/index.js';
import { CONFIG } from '../../lib/config.js';
import { money, number } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { LANDING } from './landingText.js';
import { MachineArt, machineKind } from './MachineArt.jsx';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName, serviceUnitText, unitDisplayName } from './text.js';
import { useLang } from './useLang.js';

const WRAP = 'mx-auto w-full max-w-6xl px-4 sm:px-6';
const HEADING = 'font-display text-3xl leading-snug sm:text-4xl sm:leading-snug';
const MAIN_BTN =
  'inline-flex min-h-13 items-center justify-center gap-2 rounded-lg bg-brand px-6 text-lg font-semibold text-butter transition-colors duration-150 hover:bg-brand-deep';
const BUTTER_BTN =
  'inline-flex min-h-13 items-center justify-center gap-2 rounded-lg bg-butter px-6 text-lg font-semibold text-brand transition-colors duration-150 hover:bg-butter-deep';

function shortNote(service, l) {
  if (service.price_per === 'day') return service.hour_price ? `${money(service.hour_price)} / ${l.perHour}. ${l.depositShort}` : l.depositShort;
  if (service.price_per === 'hour') return l.meterShort;
  return l.acreShort;
}

function MachineCard({ service, index, lang, t, l }) {
  const kind = machineKind(service);
  // Alternate the two brand colours so the four machines are easy to tell apart
  const dark = index % 4 === 0 || index % 4 === 3;
  return (
    <Link
      to={`/rent?service=${service.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-line bg-card transition-colors duration-150 hover:border-brand"
    >
      <div className={`flex items-end justify-center px-6 pt-8 ${dark ? 'bg-brand' : 'bg-butter'}`}>
        <MachineArt kind={kind} onDark={dark} className="h-36 w-full max-w-xs sm:h-44" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-xl font-bold leading-snug text-ink">{serviceDisplayName(service, lang)}</h3>
        <p className="text-base text-muted">{l.work[kind] || l.work.other}</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {money(service.price)}
              <span className="text-base font-normal text-muted"> / {serviceUnitText(service.price_per, lang)}</span>
            </p>
            <p className="text-sm text-muted">{shortNote(service, l)}</p>
          </div>
          <span className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-4 text-base font-semibold text-butter transition-colors duration-150 group-hover:bg-brand-deep">
            {t.bookThis}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}

function CostCheck({ services, units, lang, t, l }) {
  // Start on a per-acre machine, because that shows a full price straight away
  const [serviceId, setServiceId] = useState(
    String((services.find((s) => s.price_per === 'acre') || services[0])?.id ?? '')
  );
  const [district, setDistrict] = useState(units[0]?.district || '');
  const [unit, setUnit] = useState(units[0]?.unit || '');
  const [amount, setAmount] = useState('5');
  const [days, setDays] = useState('1');

  const service = services.find((s) => String(s.id) === serviceId);
  const isTool = service?.price_per === 'day';
  const isHourly = service?.price_per === 'hour';
  const districts = [...new Set(units.map((u) => u.district))];
  const districtUnits = units.filter((u) => u.district === district);
  const match = districtUnits.find((u) => u.unit === unit);

  const land = Math.max(0, Number(amount) || 0);
  // Round acres first, the same way the booking page does, so both pages show one price
  const acres = Number((land * (match?.acres_per_unit || 0)).toFixed(2));
  const quantity = isTool ? Math.max(0, Number(days) || 0) : acres;

  const query = new URLSearchParams({ service: serviceId });
  if (isTool) query.set('days', days);
  else {
    query.set('district', district);
    query.set('unit', unit);
    query.set('amount', amount);
  }

  return (
    <div className="grid overflow-hidden rounded-xl border border-line lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-4 bg-card p-5 sm:p-8">
        <Select
          label={l.machine}
          value={serviceId}
          onChange={(e) => setServiceId(e.target.value)}
          options={services.map((s) => ({ value: String(s.id), label: serviceDisplayName(s, lang) }))}
        />
        {isTool ? (
          <Input label={t.days} type="number" inputMode="numeric" min="1" step="1" value={days} onChange={(e) => setDays(e.target.value)} />
        ) : (
          <>
            <Select
              label={t.district}
              value={district}
              onChange={(e) => {
                const next = e.target.value;
                const nextUnits = units.filter((u) => u.district === next);
                setDistrict(next);
                if (!nextUnits.some((u) => u.unit === unit)) setUnit(nextUnits[0]?.unit || '');
              }}
              options={districts.map((d) => ({ value: d, label: d }))}
            />
            <div className="grid grid-cols-2 gap-4">
              <Input label={l.yourLand} type="number" inputMode="decimal" min="0" step="0.1" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Select
                label={t.landUnit}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                options={districtUnits.map((u) => ({ value: u.unit, label: unitDisplayName(u.unit, lang) }))}
              />
            </div>
          </>
        )}
      </div>

      <div className="on-dark flex flex-col justify-between gap-6 bg-brand p-5 text-butter sm:p-8">
        <div aria-live="polite">
          <p className="text-base text-butter/85">{l.estimate}</p>
          <p className="mt-1 text-5xl font-bold leading-tight tabular-nums">
            {isHourly ? money(service.price) : money(quantity * (service?.price || 0))}
            {isHourly ? <span className="text-xl font-medium"> / {t.unitHour}</span> : null}
          </p>
          <p className="mt-2 text-base tabular-nums text-butter/85">
            {isHourly
              ? l.hourly
              : `${number(quantity)} ${isTool ? t.unitDay : t.unitAcre} × ${money(service?.price)}`}
          </p>
          {isTool ? <p className="mt-1 text-base text-butter/85">{l.deposit}</p> : null}
          {isHourly && acres > 0 ? (
            <p className="mt-1 text-base tabular-nums text-butter/85">
              {t.acresResult}: {number(acres)}
            </p>
          ) : null}
        </div>
        <Link to={`/rent?${query}`} className={BUTTER_BTN}>
          {l.bookThis}
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export function Landing() {
  const { lang, t, toggleLang } = useLang();
  const l = LANDING[lang];
  const location = useLocation();
  const servicesApi = useApi('/public/services');
  const unitsApi = useApi('/public/land-units');

  const services = useMemo(() => servicesApi.data || [], [servicesApi.data]);
  const units = useMemo(() => unitsApi.data || [], [unitsApi.data]);
  const ready = services.length > 0 && units.length > 0;
  const failed = servicesApi.error ? servicesApi : unitsApi.error ? unitsApi : null;

  // Links such as /#machines, also from other pages. Runs again once the cards have loaded.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [location.hash, location.key, ready]);

  return (
    <div className="min-h-screen bg-page pb-20 text-ink sm:pb-0">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main>
        {/* Hero */}
        <section className="overflow-hidden bg-butter">
          <div className={`${WRAP} grid gap-x-8 lg:grid-cols-[1.05fr_1fr]`}>
            <div className="pt-10 pb-8 sm:pt-16 lg:py-24">
              <h1 className="font-display text-[2.6rem] leading-[1.25] text-brand sm:text-6xl sm:leading-[1.22] lg:text-[4.25rem]">
                {t.heroTitle}
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-brand sm:text-xl sm:leading-relaxed">
                {t.heroSubtitle}
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to="/rent" className={MAIN_BTN}>
                  {t.heroBook}
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
                <a
                  href={`tel:${CONFIG.phone}`}
                  className="inline-flex min-h-13 items-center justify-center gap-2 rounded-lg border-2 border-brand px-6 text-lg font-semibold tabular-nums text-brand transition-colors duration-150 hover:bg-butter-deep"
                >
                  <Phone className="h-5 w-5" aria-hidden="true" />
                  {CONFIG.phoneDisplay}
                </a>
              </div>
              <p className="mt-4 text-base text-brand">{l.heroNote}</p>
            </div>
            <div className="relative flex items-end justify-center">
              <div
                className="absolute right-[8%] bottom-[34%] aspect-square w-[46%] rounded-full bg-butter-deep lg:bottom-[30%]"
                aria-hidden="true"
              />
              <div className="drive-in relative w-full max-w-lg lg:max-w-none">
                <MachineArt kind="tractor" className="block w-full" />
              </div>
            </div>
          </div>
          {/* The field the tractor stands on */}
          <div className="bg-brand" aria-hidden="true">
            <svg viewBox="0 0 1200 64" preserveAspectRatio="none" className="block h-10 w-full sm:h-16">
              <g stroke="#FFF2BA" strokeWidth="2" vectorEffect="non-scaling-stroke">
                {Array.from({ length: 25 }, (_, i) => (
                  <line key={i} x1={600 + (i - 12) * 62} y1="0" x2={600 + (i - 12) * 150} y2="64" opacity="0.35" />
                ))}
              </g>
            </svg>
          </div>
        </section>

        {/* Machines */}
        <section id="machines" className={`${WRAP} scroll-mt-16 py-14 sm:py-20`}>
          <h2 className={`${HEADING} text-brand`}>{l.machinesTitle}</h2>
          <p className="mt-2 max-w-2xl text-lg text-muted">{l.machinesSub}</p>
          <div className="mt-8">
            {failed ? <ErrorBox error={failed.error} onRetry={failed.reload} /> : null}
            {!failed && !ready ? <Loading /> : null}
            {ready ? (
              <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
                {services.map((service, index) => (
                  <MachineCard key={service.id} service={service} index={index} lang={lang} t={t} l={l} />
                ))}
              </div>
            ) : null}
          </div>
        </section>

        {/* Price check: land in bigha to acres to rupees */}
        {ready ? (
          <section id="cost" className="scroll-mt-16 bg-butter">
            <div className={`${WRAP} py-14 sm:py-20`}>
              <h2 className={`${HEADING} text-brand`}>{l.costTitle}</h2>
              <p className="mt-2 mb-8 max-w-2xl text-lg text-brand">{l.costSub}</p>
              <CostCheck services={services} units={units} lang={lang} t={t} l={l} />
            </div>
          </section>
        ) : null}

        {/* How it works */}
        <section id="how-it-works" className={`${WRAP} scroll-mt-16 py-14 sm:py-20`}>
          <h2 className={`${HEADING} text-brand`}>{l.howTitle}</h2>
          <div className="mt-8 grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
            <ol>
              {t.howSteps.map((step, idx) => (
                <li key={step.title} className="relative flex gap-5 pb-8 last:pb-0">
                  {idx < t.howSteps.length - 1 ? (
                    <span className="absolute top-12 bottom-0 left-[23px] w-0.5 bg-line" aria-hidden="true" />
                  ) : null}
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-xl font-bold tabular-nums text-butter">
                    {idx + 1}
                  </span>
                  <div className="pt-1.5">
                    <h3 className="text-xl font-bold text-ink">{step.title}</h3>
                    <p className="mt-1 max-w-md text-lg leading-relaxed text-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="self-start rounded-xl bg-brand p-5 sm:p-7">
              <h3 className="text-xl font-bold text-butter">{l.msgTitle}</h3>
              <div className="mt-4 space-y-3" lang="hi">
                {l.msgs.map((msg) => (
                  <p key={msg} className="max-w-[92%] rounded-xl rounded-tl-none bg-butter px-4 py-3 text-lg leading-relaxed text-brand">
                    {msg}
                  </p>
                ))}
              </div>
              <p className="mt-4 text-sm text-butter/80">{l.msgNote}</p>
            </div>
          </div>
        </section>

        {/* Fair billing rules */}
        <section className="border-t border-line bg-card">
          <div className={`${WRAP} grid gap-8 py-14 sm:py-20 lg:grid-cols-[1fr_1.6fr] lg:gap-16`}>
            <h2 className={`${HEADING} text-brand`}>{l.fairTitle}</h2>
            <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
              {l.fair.map((item) => (
                <div key={item.title} className="border-t-2 border-brand pt-3">
                  <dt className="text-xl font-bold text-ink">{item.title}</dt>
                  <dd className="mt-1 text-lg leading-relaxed text-muted">{item.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Common questions */}
        <section className={`${WRAP} grid gap-6 py-14 sm:py-20 lg:grid-cols-[1fr_1.6fr] lg:gap-16`}>
          <h2 className={`${HEADING} text-brand`}>{t.faqTitle}</h2>
          <div className="divide-y divide-line border-y border-line">
            {t.faqs.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown className="h-5 w-5 shrink-0 text-brand group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-5 text-lg leading-relaxed text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Last call to book */}
        <section className="on-dark overflow-hidden bg-brand text-butter">
          <div className={`${WRAP} grid items-end gap-8 pt-14 sm:pt-20 lg:grid-cols-[1.2fr_1fr]`}>
            <div className="lg:pb-20">
              <h2 className="font-display text-4xl leading-snug sm:text-5xl sm:leading-snug">{l.endTitle}</h2>
              <p className="mt-3 text-lg text-butter/85">{l.endSub}</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to="/rent" className={BUTTER_BTN}>
                  {t.heroBook}
                </Link>
                <a
                  href={`tel:${CONFIG.phone}`}
                  className="inline-flex min-h-13 items-center justify-center gap-2 rounded-lg border-2 border-butter px-6 text-lg font-semibold tabular-nums text-butter transition-colors duration-150 hover:bg-brand-deep"
                >
                  <Phone className="h-5 w-5" aria-hidden="true" />
                  {CONFIG.phoneDisplay}
                </a>
              </div>
            </div>
            <MachineArt kind="harvester" onDark className="mx-auto block w-full max-w-md" />
          </div>
        </section>
      </main>

      <footer className="bg-butter text-brand">
        <div className={`${WRAP} grid gap-8 py-10 text-base sm:grid-cols-[1.6fr_1fr_1fr]`}>
          <div>
            <p className="font-display text-2xl">{lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}</p>
            <p className="mt-2 max-w-sm">
              {t.footerArea}: {lang === 'hi' ? CONFIG.areaHi : CONFIG.areaEn}
            </p>
          </div>
          <div>
            <p className="font-bold">{t.footerPhone}</p>
            <a href={`tel:${CONFIG.phone}`} className="inline-block py-1 tabular-nums hover:underline">
              {CONFIG.phoneDisplay}
            </a>
            <p>{lang === 'hi' ? CONFIG.hoursHi : CONFIG.hoursEn}</p>
          </div>
          <nav className="flex flex-col items-start" aria-label="Footer">
            <Link to="/#machines" className="py-1 hover:underline">{t.navMachines}</Link>
            <Link to="/rent" className="py-1 hover:underline">{t.navBook}</Link>
            <Link to="/login" className="py-1 hover:underline">{t.navStaff}</Link>
          </nav>
        </div>
      </footer>

      {/* Phone only: call and book are always one thumb away */}
      <div className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 gap-3 border-t border-line bg-card px-4 py-3 sm:hidden">
        <a
          href={`tel:${CONFIG.phone}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border-2 border-brand text-lg font-semibold text-brand"
        >
          <Phone className="h-5 w-5" aria-hidden="true" />
          {l.call}
        </a>
        <Link
          to="/rent"
          className="inline-flex min-h-12 items-center justify-center rounded-lg bg-brand text-lg font-semibold text-butter"
        >
          {l.book}
        </Link>
      </div>
    </div>
  );
}
