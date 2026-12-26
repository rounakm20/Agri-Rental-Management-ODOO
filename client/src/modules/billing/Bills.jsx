import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Copy, Send } from 'lucide-react';
import {
  Button,
  Empty,
  ErrorBox,
  Input,
  Loading,
  Page,
  Panel,
  Select,
  Table,
  Tabs,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { date, money, phone, seasonName, todayISO } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

// 'Seed Drill (DR-1001)' with the machine in the chosen language
const itemLabel = (label) => label.replace(/^[^(]+(?= \()/, (name) => tr(name));

export function Bills() {
  useAppLang();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState('due');
  const [villageFilter, setVillageFilter] = useState(() => searchParams.get('village') || '');
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    const v = searchParams.get('village') || '';
    if (v) setVillageFilter(v);
  }, [searchParams]);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('status', tab);
    if (villageFilter) sp.set('village', villageFilter);
    return `/bills?${sp.toString()}`;
  }, [tab, villageFilter]);

  const allBillsApi = useApi('/bills', REAL);
  const billsApi = useApi(query, { ...REAL, every: REAL_STAFF_BOOKINGS ? 15000 : 0 });
  const detailApi = useApi(selectedId ? `/bills/${selectedId}` : null, REAL);

  const villages = useMemo(() => {
    const list = allBillsApi.data || [];
    return [...new Set(list.map((b) => b.farmer?.village).filter(Boolean))].sort();
  }, [allBillsApi.data]);

  // Payment form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payDate, setPayDate] = useState(todayISO());
  const [savingPay, setSavingPay] = useState(false);
  const [reminding, setReminding] = useState(false);

  const bill = detailApi.data;

  // Who still has to pay, for all bills of one farmer together
  const owing = useMemo(() => {
    const farmers = new Map();
    for (const { farmer, due } of allBillsApi.data || []) {
      if (due > 0) farmers.set(farmer.id, { ...farmer, due: (farmers.get(farmer.id)?.due || 0) + due });
    }
    return [...farmers.values()].sort((a, b) => b.due - a.due);
  }, [allBillsApi.data]);

  const handleVillageChange = (value) => {
    setVillageFilter(value);
    const next = new URLSearchParams(searchParams);
    if (value) next.set('village', value);
    else next.delete('village');
    setSearchParams(next, { replace: true });
  };

  const handleAddPayment = async (e) => {
    e.preventDefault();
    if (!bill) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast('Enter a valid payment amount', 'bad');
      return;
    }
    if (amt > bill.due) {
      toast(tr('Payment cannot be more than due amount ({amount})', { amount: money(bill.due) }), 'bad');
      return;
    }

    setSavingPay(true);
    try {
      await api('POST', `/bills/${bill.id}/payments`, {
        amount: amt,
        method: payMethod,
        paid_on: payDate,
      }, REAL);
      toast('Payment recorded');
      setPayAmount('');
      detailApi.reload();
      billsApi.reload();
      allBillsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not save payment', 'bad');
    } finally {
      setSavingPay(false);
    }
  };

  const handleRemind = async () => {
    if (!bill) return;
    setReminding(true);
    try {
      await api('POST', `/bills/${bill.id}/remind`, undefined, REAL);
      toast('Reminder saved. See it on the Messages page.');
    } catch (err) {
      toast(err.message || 'Could not send reminder', 'bad');
    } finally {
      setReminding(false);
    }
  };

  const handleCopyLink = async () => {
    if (!bill) return;
    const url = `${window.location.origin}/bill/${bill.public_token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Bill link copied');
    } catch {
      toast(`/bill/${bill.public_token}`);
    }
  };

  const columns = [
    { key: 'farmer', label: 'Farmer', render: (r) => <span className="font-medium text-ink">{r.farmer?.name}</span> },
    { key: 'village', label: 'Village', render: (r) => r.farmer?.village || '—' },
    { key: 'season', label: 'Season', render: (r) => seasonName(r.season) },
    { key: 'total', label: 'Total', align: 'right', render: (r) => money(r.total) },
    { key: 'paid', label: 'Paid', align: 'right', render: (r) => money(r.paid) },
    {
      key: 'due',
      label: 'Due',
      align: 'right',
      render: (r) => (
        <span className={r.due > 0 ? 'font-semibold text-warn' : 'text-good'}>
          {money(r.due)}
        </span>
      ),
    },
  ];

  return (
    <Page title="Bills">
      <div className="space-y-4">
        {owing.length > 0 ? (
          <section className="rounded-lg border border-butter-deep bg-butter p-4">
            <p className="text-sm font-medium text-ink">
              {tr(owing.length === 1 ? '{n} farmer still to pay' : '{n} farmers still to pay', { n: owing.length })}
            </p>
            <p className="text-3xl font-bold tabular-nums text-brand">{money(owing.reduce((sum, f) => sum + f.due, 0))}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {owing.slice(0, 5).map((f) => (
                <li key={f.id} className="rounded border border-butter-deep bg-card px-2 py-1 text-sm text-ink">
                  {f.name}: <strong className="tabular-nums">{money(f.due)}</strong>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'due', label: 'Due' },
              { value: 'paid', label: 'Paid' },
            ]}
          />
          <div className="w-full sm:w-56">
            <select
              aria-label={tr('Filter by village')}
              value={villageFilter}
              onChange={(e) => handleVillageChange(e.target.value)}
              className="block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink md:min-h-10"
            >
              <option value="">{tr('All villages')}</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Table
          columns={columns}
          rows={billsApi.data || []}
          loading={billsApi.loading}
          error={billsApi.error}
          onRetry={billsApi.reload}
          onRowClick={(row) => setSelectedId(row.id)}
          empty={
            <Empty
              title={tab === 'due' ? 'No due bills' : 'No paid bills yet'}
              text="Try switching tabs or clearing the village filter."
            />
          }
        />
      </div>

      {/* Bill Detail Panel */}
      <Panel
        open={Boolean(selectedId)}
        title={bill ? tr('Bill — {name}', { name: bill.farmer?.name }) : 'Bill'}
        onClose={() => {
          setSelectedId(null);
          setPayAmount('');
        }}
      >
        {detailApi.loading ? <Loading /> : null}
        {detailApi.error ? <ErrorBox error={detailApi.error} onRetry={detailApi.reload} /> : null}

        {bill ? (
          <div className="space-y-6">
            <div className="rounded-lg border border-line bg-page p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-ink">{bill.farmer?.name}</h3>
                  <p className="text-sm text-muted">
                    {bill.farmer?.village} · {phone(bill.farmer?.phone)}
                  </p>
                </div>
                <span className="text-xs text-muted">{seasonName(bill.season)}</span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                <div>
                  <p className="text-xs text-muted">{tr('Total')}</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">{money(bill.total)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">{tr('Paid')}</p>
                  <p className="text-sm font-semibold tabular-nums text-good">{money(bill.paid)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">{tr('Due')}</p>
                  <p className={`text-sm font-semibold tabular-nums ${bill.due > 0 ? 'text-warn' : 'text-good'}`}>
                    {money(bill.due)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {bill.due > 0 ? (
                <Button loading={reminding} onClick={handleRemind}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                 {tr('Send reminder')}
                </Button>
              ) : null}
              <Button onClick={handleCopyLink}>
                <Copy className="h-4 w-4" aria-hidden="true" />
               {tr('Copy bill link')}
              </Button>
            </div>

            {/* Jobs */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">{tr('Jobs')}</h4>
              <div className="divide-y divide-line rounded-lg border border-line bg-card">
                {(bill.items || []).map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-ink">{itemLabel(item.label)}</p>
                      <p className="text-xs text-muted">
                        {date(item.date)} · {item.quantity} {tr(item.unit)} × {money(item.price)}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-ink">
                      {money(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Payments */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">{tr('Payments')}</h4>
              {bill.payments?.length ? (
                <div className="divide-y divide-line rounded-lg border border-line bg-card">
                  {bill.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                      <div>
                        <p className="font-medium uppercase text-ink">{tr(p.method)}</p>
                        <p className="text-xs text-muted">{date(p.paid_on)}</p>
                      </div>
                      <span className="font-medium tabular-nums text-good">{money(p.amount)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">{tr('No payments recorded yet.')}</p>
              )}
            </div>

            {/* Add Payment */}
            {bill.due > 0 ? (
              <form onSubmit={handleAddPayment} className="space-y-3 border-t border-line pt-4">
                <h4 className="text-sm font-semibold text-ink">{tr('Add payment')}</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Amount (₹)"
                    type="number"
                    min="1"
                    max={bill.due}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder={tr('Max {n}', { n: bill.due })}
                  />
                  <Select
                    label="Method"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    options={[
                      { value: 'cash', label: 'Cash' },
                      { value: 'upi', label: 'UPI' },
                    ]}
                  />
                </div>
                <Input
                  label="Date"
                  type="date"
                  max={todayISO()}
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
                <Button kind="main" type="submit" loading={savingPay} className="w-full">
                 {tr('Record payment')}
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
