import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  ShieldCheck,
  Sprout,
  Tractor,
  Wheat,
  Wrench,
} from 'lucide-react';
import { Card, ErrorBox, Input, Loading, Select } from '../../components/index.js';
import { CONFIG } from '../../lib/config.js';
import { money, number } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName, serviceUnitText, unitDisplayName } from './text.js';
import { useLang } from './useLang.js';

function serviceIcon(service) {
  const lower = String(service?.name || '').toLowerCase();
  if (lower.includes('seed')) return Sprout;
  if (lower.includes('harvester')) return Wheat;
  if (lower.includes('tool') || service?.price_per === 'day') return Wrench;
  return Tractor;
}

function serviceDescription(service, t) {
  const lower = String(service?.name || '').toLowerCase();
  if (lower.includes('seed')) return t.serviceDesc.seed_drill;
  if (lower.includes('harvester')) return t.serviceDesc.harvester;
  if (service?.price_per === 'day') return t.serviceDesc.day;
  if (service?.price_per === 'hour') return t.serviceDesc.hour;
  return t.serviceDesc.acre;
}

export function Landing() {
  const { lang, t, toggleLang } = useLang();
  const servicesApi = useApi('/public/services');
  const unitsApi = useApi('/public/land-units');

  const [district, setDistrict] = useState('');
  const [unit, setUnit] = useState('');
  const [amount, setAmount] = useState('1');

  const isHi = lang === 'hi';

  const districts = useMemo(() => {
    const list = unitsApi.data || [];
    const seen = [...new Set(list.map((u) => u.district))];
    return seen.map((d) => ({ value: d, label: d }));
  }, [unitsApi.data]);

  const activeDistrict = district || districts[0]?.value || '';

  const unitOptions = useMemo(() => {
    const list = (unitsApi.data || []).filter((u) => u.district === activeDistrict);
    return list.map((u) => ({
      value: u.unit,
      label: unitDisplayName(u.unit, lang),
    }));
  }, [unitsApi.data, activeDistrict, lang]);

  const activeUnit =
    unitOptions.some((o) => o.value === unit) ? unit : unitOptions[0]?.value || '';

  const convertedAcres = useMemo(() => {
    const match = (unitsApi.data || []).find(
      (u) => u.district === activeDistrict && u.unit === activeUnit
    );
    const qty = Number(amount);
    if (!match || !Number.isFinite(qty) || qty <= 0) return 0;
    return qty * match.acres_per_unit;
  }, [unitsApi.data, activeDistrict, activeUnit, amount]);

  const trustPoints = isHi
    ? [
        {
          icon: ShieldCheck,
          title: 'साफ और तय रेट',
          text: 'काम शुरू होने से पहले ही किराया तय रहता है। डीजल और ऑपरेटर की अलग चिंता नहीं।',
        },
        {
          icon: Clock,
          title: 'तय समय पर मशीन',
          text: 'कतार और समय की जानकारी फोन पर मिलती है ताकि खेत में इंतजार न करना पड़े।',
        },
        {
          icon: CheckCircle2,
          title: 'काम के बाद बिल',
          text: 'मीटर या एकड़ की जांच के बाद ही बिल बनता है। नकद या UPI से आसान भुगतान।',
        },
      ]
    : [
        {
          icon: ShieldCheck,
          title: 'Clear fixed rates',
          text: 'Know the rate before work starts. Diesel and operator are already included.',
        },
        {
          icon: Clock,
          title: 'On-time arrival',
          text: 'Get your queue slot confirmed by phone so you are never left waiting.',
        },
        {
          icon: CheckCircle2,
          title: 'Fair post-job billing',
          text: 'Bills are generated only after checking meter hours or acres. Pay by cash or UPI.',
        },
      ];

  const stats = isHi
    ? [
        { value: '1,200+', label: 'किसान जुड़े हुए' },
        { value: '4', label: 'प्रमुख मशीन श्रेणियां' },
        { value: '0', label: 'लॉगिन की जरूरत' },
        { value: '₹300+', label: 'शुरुआती किराया' },
      ]
    : [
        { value: '1,200+', label: 'Local farmers served' },
        { value: '4', label: 'Machine categories' },
        { value: '0', label: 'Login needed to book' },
        { value: '₹300+', label: 'Starting daily rate' },
      ];

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton />

      {/* Hero */}
      <section className="border-b border-line bg-card">
        <div className="mx-auto grid max-w-5xl gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-line bg-page px-3 py-1 text-xs font-medium text-brand">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isHi ? CONFIG.areaHi : CONFIG.areaEn}</span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-[42px] lg:leading-tight">
              {t.heroTitle}
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              {t.heroSubtitle}
            </p>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
              <Link
                to="/rent"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-brand bg-brand px-6 text-base font-medium text-white transition-colors duration-150 hover:opacity-90"
              >
                <span>{t.heroBook}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href={`tel:${CONFIG.phone}`}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-card px-6 text-base font-medium text-ink transition-colors duration-150 hover:bg-page"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t.heroCall}: {CONFIG.phoneDisplay}
                </span>
              </a>
            </div>
          </div>

          {/* Snapshot rate summary card */}
          <aside className="rounded-lg border border-line bg-page p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {isHi ? 'सीधे किराया दरें' : 'Standard rental rates'}
              </h2>
              <span className="text-xs text-muted">{isHi ? 'सीजन 2026' : 'Season 2026'}</span>
            </div>

            <div className="divide-y divide-line">
              {(servicesApi.data || []).map((service) => (
                <div key={service.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="font-medium text-ink">
                    {serviceDisplayName(service, lang)}
                  </span>
                  <span className="shrink-0 tabular-nums text-ink">
                    <strong>{money(service.price)}</strong>
                    <span className="text-xs text-muted">
                      {' '}/ {serviceUnitText(service.price_per, lang)}
                    </span>
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
              <span>{isHi ? 'डीजल व ऑपरेटर शामिल' : 'Diesel & operator included'}</span>
              <a href="#converter" className="font-medium text-brand hover:underline">
                {isHi ? 'एकड़ नापें →' : 'Convert land →'}
              </a>
            </div>
          </aside>
        </div>
      </section>

      {/* Key numbers strip */}
      <section className="border-b border-line bg-page">
        <div className="mx-auto grid max-w-5xl grid-cols-2 divide-x divide-y divide-line px-4 sm:grid-cols-4 sm:divide-y-0 sm:px-6">
          {stats.map((s) => (
            <div key={s.label} className="px-4 py-5 text-center first:pl-0 last:pr-0">
              <p className="text-2xl font-semibold tabular-nums text-ink">{s.value}</p>
              <p className="mt-0.5 text-xs text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <main className="mx-auto max-w-5xl space-y-14 px-4 py-12 sm:px-6 sm:py-16">
        {/* Machines */}
        <section id="machines" className="scroll-mt-20 space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-ink">{t.machinesTitle}</h2>
              <p className="mt-1 text-base text-muted">{t.machinesSub}</p>
            </div>
            <Link
              to="/rent"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
            >
              <span>{isHi ? 'सभी बुकिंग अनुरोध भेजें' : 'Start a booking request'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {servicesApi.loading ? <Loading /> : null}
          {servicesApi.error ? (
            <ErrorBox error={servicesApi.error} onRetry={servicesApi.reload} />
          ) : null}

          {!servicesApi.loading && !servicesApi.error ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {(servicesApi.data || []).map((service) => {
                const Icon = serviceIcon(service);
                return (
                  <article
                    key={service.id}
                    className="flex flex-col justify-between rounded-lg border border-line bg-card p-6 transition-colors duration-150 hover:border-brand"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-page text-brand">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <span className="rounded border border-line bg-page px-2.5 py-1 text-xs font-medium text-muted">
                          {isHi ? 'उपलब्ध' : 'Available'}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-lg font-semibold text-ink">
                          {serviceDisplayName(service, lang)}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted">
                          {serviceDescription(service, t)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
                      <div>
                        <p className="text-2xl font-semibold tabular-nums text-ink">
                          {money(service.price)}{' '}
                          <span className="text-sm font-normal text-muted">
                            / {serviceUnitText(service.price_per, lang)}
                          </span>
                        </p>
                        {service.price_per === 'day' ? (
                          <p className="mt-0.5 text-xs text-muted">{t.depositNote}</p>
                        ) : service.price_per === 'hour' ? (
                          <p className="mt-0.5 text-xs text-muted">{t.meterNote}</p>
                        ) : (
                          <p className="mt-0.5 text-xs text-muted">
                            {isHi ? 'डीजल और ऑपरेटर सहित' : 'Diesel & operator included'}
                          </p>
                        )}
                      </div>

                      <Link
                        to={`/rent?service=${service.id}`}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-page md:min-h-10"
                      >
                        <span>{t.bookThis}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Trust / Why us */}
        <section className="space-y-6">
          <h2 className="text-2xl font-semibold text-ink">
            {isHi ? 'किसानों का भरोसा क्यों है' : 'Why farmers choose Dharti'}
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {trustPoints.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-lg border border-line bg-card p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-page text-brand">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.text}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 space-y-6">
          <h2 className="text-2xl font-semibold text-ink">{t.howTitle}</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {t.howSteps.map((step, idx) => (
              <div key={step.title} className="rounded-lg border border-line bg-card p-6">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-semibold tabular-nums text-white">
                  {idx + 1}
                </span>
                <h3 className="mt-4 text-base font-semibold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Land converter */}
        <section id="converter" className="scroll-mt-20 space-y-4">
          <Card title={t.converterTitle}>
            <p className="mb-4 text-sm text-muted">{t.converterSub}</p>
            {unitsApi.loading ? <Loading /> : null}
            {unitsApi.error ? (
              <ErrorBox error={unitsApi.error} onRetry={unitsApi.reload} />
            ) : null}
            {!unitsApi.loading && !unitsApi.error ? (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4 md:items-end">
                <Select
                  label={t.district}
                  value={activeDistrict}
                  onChange={(e) => {
                    setDistrict(e.target.value);
                    setUnit('');
                  }}
                  options={districts}
                />
                <Select
                  label={t.landUnit}
                  value={activeUnit}
                  onChange={(e) => setUnit(e.target.value)}
                  options={unitOptions}
                />
                <Input
                  label={t.landAmount}
                  type="number"
                  min="0"
                  step="0.1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <div className="rounded-lg border border-brand bg-page px-4 py-2.5">
                  <p className="text-xs font-medium text-brand">{t.acresResult}</p>
                  <p className="text-2xl font-semibold tabular-nums text-ink">
                    {number(convertedAcres, 2)}
                  </p>
                </div>
              </div>
            ) : null}
          </Card>
        </section>

        {/* FAQ */}
        <section className="space-y-6">
          <h2 className="text-2xl font-semibold text-ink">{t.faqTitle}</h2>
          <div className="divide-y divide-line rounded-lg border border-line bg-card">
            {t.faqs.map((item) => (
              <div key={item.q} className="p-6">
                <h3 className="text-base font-semibold text-ink">{item.q}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-ink">
                {isHi ? 'खेत तैयार है? अभी मशीन बुक करें।' : 'Ready for fieldwork? Book a machine today.'}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {isHi
                  ? 'ऑनलाइन अनुरोध भेजें या सीधे हमारे नंबर पर कॉल करें।'
                  : 'Send a quick request online or call us directly to confirm a slot.'}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/rent"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-brand bg-brand px-5 text-sm font-medium text-white transition-colors duration-150 hover:opacity-90"
              >
                {t.heroBook}
              </Link>
              <a
                href={`tel:${CONFIG.phone}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-card px-5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-page"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>{CONFIG.phoneDisplay}</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-line bg-card">
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 text-sm sm:grid-cols-3 sm:px-6">
          <div>
            <p className="font-semibold text-ink">
              {isHi ? CONFIG.businessNameHi : CONFIG.businessName}
            </p>
            <p className="mt-1 text-muted">
              {t.footerArea}: {isHi ? CONFIG.areaHi : CONFIG.areaEn}
            </p>
          </div>
          <div>
            <p className="font-medium text-ink">{t.footerPhone}</p>
            <a
              href={`tel:${CONFIG.phone}`}
              className="mt-1 inline-block text-brand hover:underline"
            >
              {CONFIG.phoneDisplay}
            </a>
            <p className="mt-1 text-muted">
              {t.footerHours}: {isHi ? CONFIG.hoursHi : CONFIG.hoursEn}
            </p>
          </div>
          <div className="flex flex-col gap-1 sm:items-end">
            <Link to="/rent" className="text-muted transition-colors duration-150 hover:text-ink">
              {t.navBook}
            </Link>
            <Link to="/login" className="text-muted transition-colors duration-150 hover:text-ink">
              {t.navStaff}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
