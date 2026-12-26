import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Phone, Sprout, Tractor, Wheat, Wrench } from 'lucide-react';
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

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton={false} />

      {/* Hero */}
      <section className="border-b border-line bg-card">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-2xl space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              {t.heroTitle}
            </h1>
            <p className="text-base leading-relaxed text-muted sm:text-lg">
              {t.heroSubtitle}
            </p>
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
              <Link
                to="/rent"
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-brand bg-brand px-6 text-base font-medium text-white transition-colors duration-150 hover:opacity-90"
              >
                {t.heroBook}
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
        </div>
      </section>

      <main className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:px-6 sm:py-14">
        {/* Machines */}
        <section id="machines" className="scroll-mt-20 space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-ink">{t.machinesTitle}</h2>
            <p className="mt-1 text-base text-muted">{t.machinesSub}</p>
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
                    className="flex flex-col justify-between rounded-lg border border-line bg-card p-6"
                  >
                    <div className="space-y-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-brand">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-ink">
                          {serviceDisplayName(service, lang)}
                        </h3>
                        <p className="mt-1 text-base text-muted">
                          {serviceDescription(service, t)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
                      <div>
                        <p className="text-xl font-semibold tabular-nums text-ink">
                          {money(service.price)}{' '}
                          <span className="text-sm font-normal text-muted">
                            / {serviceUnitText(service.price_per, lang)}
                          </span>
                        </p>
                        {service.price_per === 'day' ? (
                          <p className="mt-0.5 text-xs text-muted">{t.depositNote}</p>
                        ) : service.price_per === 'hour' ? (
                          <p className="mt-0.5 text-xs text-muted">{t.meterNote}</p>
                        ) : null}
                      </div>

                      <Link
                        to={`/rent?service=${service.id}`}
                        className="inline-flex min-h-12 items-center justify-center rounded-lg border border-line bg-card px-4 text-base font-medium text-ink transition-colors duration-150 hover:bg-page md:min-h-10 md:text-sm"
                      >
                        {t.bookThis}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 space-y-6">
          <h2 className="text-2xl font-semibold text-ink">{t.howTitle}</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {t.howSteps.map((step, idx) => (
              <div key={step.title} className="rounded-lg border border-line bg-card p-6">
                <p className="text-sm font-semibold tabular-nums text-brand">0{idx + 1}</p>
                <h3 className="mt-2 text-base font-semibold text-ink">{step.title}</h3>
                <p className="mt-1 text-base text-muted">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Land converter */}
        <section className="space-y-4">
          <Card title={t.converterTitle}>
            <p className="mb-4 text-base text-muted">{t.converterSub}</p>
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
                <div className="rounded-lg border border-line bg-page px-4 py-2.5">
                  <p className="text-xs text-muted">{t.acresResult}</p>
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
                <p className="mt-1.5 text-base text-muted">{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-line bg-card">
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 text-sm sm:grid-cols-3 sm:px-6">
          <div>
            <p className="font-semibold text-ink">
              {lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}
            </p>
            <p className="mt-1 text-muted">
              {t.footerArea}: {lang === 'hi' ? CONFIG.areaHi : CONFIG.areaEn}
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
              {t.footerHours}: {lang === 'hi' ? CONFIG.hoursHi : CONFIG.hoursEn}
            </p>
          </div>
          <div className="sm:text-right">
            <Link to="/login" className="text-muted transition-colors duration-150 hover:text-ink">
              {t.navStaff}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
