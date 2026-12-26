import { useParams } from 'react-router';
import { Printer } from 'lucide-react';
import { Button, Card, ErrorBox, Loading, Status } from '../../components/index.js';
import { CONFIG } from '../../lib/config.js';
import { date as formatDate, money, number, seasonName } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { PublicHeader } from './PublicHeader.jsx';
import { serviceDisplayName, serviceUnitText } from './text.js';
import { useLang } from './useLang.js';

// 'Seed Drill (DR-1001)' with the machine in the chosen language
function itemLabel(label, lang) {
  const [name, ...rest] = label.split(' (');
  return [serviceDisplayName(name, lang), ...rest].join(' (');
}

export function Bill() {
  const { token } = useParams();
  const { lang, t, toggleLang } = useLang();
  const billApi = useApi(token ? `/public/bill/${encodeURIComponent(token)}` : null);
  const bill = billApi.data;

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-ink">{t.billTitle}</h1>
          {bill ? (
            <Button kind="plain" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{t.billPrint}</span>
            </Button>
          ) : null}
        </div>

        {billApi.loading ? <Loading /> : null}
        {billApi.error ? (
          <ErrorBox error={billApi.error} onRetry={billApi.reload} />
        ) : null}

        {!billApi.loading && !billApi.error && bill ? (
          <Card className="print-only-card">
            <div className="space-y-6">
              {/* Bill header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                <div>
                  <p className="text-lg font-semibold text-ink">
                    {lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}
                  </p>
                  <p className="mt-0.5 text-sm text-muted">
                    {t.billSeason}: {seasonName(bill.season, lang)}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-base font-semibold text-ink">{bill.farmer?.name}</p>
                  <p className="text-sm text-muted">
                    {t.billVillage}: {bill.farmer?.village}
                  </p>
                  <div className="mt-1.5">
                    <Status
                      value={bill.due > 0 ? 'due' : 'paid'}
                      label={bill.due > 0 ? t.billDue : t.billAllPaid}
                    />
                  </div>
                </div>
              </div>

              {/* Jobs */}
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-ink">{t.billJobs}</h2>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line bg-page">
                        <th className="px-3 py-2.5 text-left font-medium text-muted">{t.billItem}</th>
                        <th className="hidden px-3 py-2.5 text-left font-medium text-muted sm:table-cell">{t.billDate}</th>
                        <th className="px-3 py-2.5 text-right font-medium text-muted">{t.billQty}</th>
                        <th className="hidden px-3 py-2.5 text-right font-medium text-muted sm:table-cell">{t.billRate}</th>
                        <th className="px-3 py-2.5 text-right font-medium text-muted">{t.billAmount}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(bill.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5 text-ink">
                            {itemLabel(item.label, lang)}
                            {/* On a phone the date and rate have no columns of their own */}
                            <p className="text-xs text-muted sm:hidden">
                              {formatDate(item.date, t.locale)} · {money(item.price)} / {serviceUnitText(item.unit, lang)}
                            </p>
                          </td>
                          <td className="hidden px-3 py-2.5 whitespace-nowrap text-muted sm:table-cell">
                            {formatDate(item.date, t.locale)}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-ink">
                            {number(item.quantity, 2)} {serviceUnitText(item.unit, lang)}
                          </td>
                          <td className="hidden px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-ink sm:table-cell">
                            {money(item.price)}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap font-medium tabular-nums text-ink">
                            {money(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payments */}
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-ink">{t.billPayments}</h2>
                {bill.payments && bill.payments.length > 0 ? (
                  <div className="divide-y divide-line rounded-lg border border-line">
                    {bill.payments.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-muted">{formatDate(payment.paid_on, t.locale)}</span>
                          <span className="font-medium text-ink">
                            {payment.method === 'upi' ? t.methodUpi : t.methodCash}
                          </span>
                        </div>
                        <span className="font-medium tabular-nums text-good">
                          {money(payment.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-line bg-page p-4 text-sm text-muted">
                    {t.billNoPayments}
                  </p>
                )}
              </div>

              {/* Summary */}
              <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                <div className="rounded-lg border border-line bg-page p-4">
                  <p className="text-xs text-muted">{t.billTotal}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
                    {money(bill.total)}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-page p-4">
                  <p className="text-xs text-muted">{t.billPaid}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-good">
                    {money(bill.paid)}
                  </p>
                </div>
                <div className="rounded-lg border border-brand bg-card p-4">
                  <p className="text-xs text-muted">{t.billDue}</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">
                    {money(bill.due)}
                  </p>
                </div>
              </div>
            </div>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
