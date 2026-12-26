import { Printer } from 'lucide-react';
import { Button, Card, ErrorBox, Loading } from '../../components/index.js';
import { CONFIG } from '../../lib/config.js';
import { date as formatDate, fullAddress, money, number } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { serviceDisplayName, serviceUnitText } from './text.js';

// The bill at booking time. The final bill is made after the work, see Bill.jsx.
export function SlipBill({ token, lang, t }) {
  const { data: slip, loading, error, reload } = useApi(`/public/slip/${encodeURIComponent(token)}`);

  if (loading) return <Loading text={t.loading} />;
  if (error) return <ErrorBox error={error} onRetry={reload} retryLabel={t.tryAgain} />;

  const open = slip.items.filter((item) => item.status !== 'cancelled');
  return (
    <Card className="print-only-card text-left">
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-lg font-semibold text-ink">{lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}</p>
            <p className="text-sm tabular-nums text-muted">{CONFIG.phoneDisplay}</p>
            <p className="text-sm text-muted">
              {t.slipMade}: {formatDate(slip.created_at, t.locale)}
            </p>
          </div>
          <div className="max-w-xs sm:text-right">
            <p className="text-base font-semibold text-ink">{slip.name}</p>
            <p className="text-sm break-words text-muted">{fullAddress(slip.address, slip.village, lang)}</p>
          </div>
        </div>

        <p className="rounded-lg bg-butter px-3 py-2 text-base font-medium text-brand">{t.slipNote}</p>

        <ul className="divide-y divide-line rounded-lg border border-line">
          {slip.items.map((item) => {
            const cancelled = item.status === 'cancelled';
            return (
              <li key={item.booking_no} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className={`text-base font-medium ${cancelled ? 'text-muted line-through' : 'text-ink'}`}>
                    {item.tool_name || serviceDisplayName(item.service, lang)}
                  </p>
                  <p className="text-sm tabular-nums text-muted">
                    {item.booking_no} · {formatDate(item.wanted_on, t.locale)}
                  </p>
                  <p className="text-sm tabular-nums text-muted">
                    {item.quantity ? `${number(item.quantity)} ${serviceUnitText(item.unit, lang)} × ` : ''}
                    {money(item.rate)}
                    {item.quantity ? '' : ` / ${serviceUnitText(item.unit, lang)}`}
                  </p>
                  {!item.tool_name && (item.hours || item.days) ? (
                    <p className="text-sm tabular-nums text-muted">
                      {t.timeWanted}: {item.hours ? `${item.hours} ${t.unitHour}` : `${item.days} ${t.unitDay}`}
                    </p>
                  ) : null}
                </div>
                <p className="shrink-0 text-right text-base font-semibold tabular-nums text-ink">
                  {cancelled ? t.trackOther.cancelled : item.amount === null ? t.byMeter : money(item.amount)}
                </p>
              </li>
            );
          })}
        </ul>

        <dl className="space-y-2 border-t border-line pt-4 text-base">
          <div className="flex justify-between gap-4 text-xl font-semibold text-ink">
            <dt>{t.estimateLabel}</dt>
            <dd className="tabular-nums">
              {slip.total > 0 || !slip.by_meter ? money(slip.total) : t.byMeter}
              {slip.total > 0 && slip.by_meter ? ' +' : ''}
            </dd>
          </div>
          {slip.deposit > 0 ? (
            <div className="flex justify-between gap-4 text-muted">
              <dt>{t.slipDeposit}</dt>
              <dd className="tabular-nums">{money(slip.deposit)}</dd>
            </div>
          ) : null}
          {open.some((item) => item.unit === 'hour' && !item.tool_name) ? (
            <p className="text-sm text-muted">{t.estimateHourlyHint}</p>
          ) : null}
        </dl>

        <Button className="no-print w-full sm:w-auto" onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          {t.billPrint}
        </Button>
      </div>
    </Card>
  );
}
