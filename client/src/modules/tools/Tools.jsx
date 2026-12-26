import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Button,
  Empty,
  Input,
  Page,
  Panel,
  Select,
  Status,
  Table,
  Tabs,
  ToolArt,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { cleanPhone, date, dateTime, money, phone } from '../../lib/format.js';
import { typedDigits, typedPhone } from '../../lib/limits.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

export function Tools() {
  useAppLang();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const bookingIdParam = searchParams.get('booking') || '';

  const toolsApi = useApi('/tools', { ...REAL, every: REAL_STAFF_BOOKINGS ? 30000 : 0 });
  const booking = useApi(bookingIdParam ? `/bookings/${bookingIdParam}` : null, REAL).data;
  const [giveTool, setGiveTool] = useState(null);
  const [returnTool, setReturnTool] = useState(null);
  const [returnSummary, setReturnSummary] = useState(null);

  // Give form
  const [fPhone, setFPhone] = useState('');
  const [farmer, setFarmer] = useState(null);
  const [lookupDone, setLookupDone] = useState(false);
  const [timeUnit, setTimeUnit] = useState('days');
  const [days, setDays] = useState('1');
  const [kind, setKind] = useState('all');
  const service = (useApi('/public/services').data || []).find((s) => s.price_per === 'day');
  const [conditionOut, setConditionOut] = useState('Good');
  const [saving, setSaving] = useState(false);

  // Return form
  const [conditionIn, setConditionIn] = useState('Good');
  const [damageAmount, setDamageAmount] = useState('0');

  // From a booking: its farmer and days are already known
  useEffect(() => {
    if (!booking) return;
    setFPhone(booking.farmer.phone);
    setTimeUnit(booking.hours ? 'hours' : 'days');
    setDays(String(booking.hours || booking.days || 1));
  }, [booking]);

  useEffect(() => {
    const digits = cleanPhone(fPhone);
    if (digits.length !== 10) {
      setFarmer(null);
      setLookupDone(false);
      return undefined;
    }
    let cancelled = false;
    api('GET', `/farmers?phone=${digits}`, undefined, REAL)
      .then((res) => {
        if (!cancelled) {
          setFarmer(res);
          setLookupDone(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFarmer(null);
          setLookupDone(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fPhone]);

  const handleGive = async (e) => {
    e.preventDefault();
    if (!giveTool) return;
    if (!farmer) {
      toast('Enter a registered farmer phone number', 'bad');
      return;
    }
    setSaving(true);
    try {
      await api('POST', '/tool-rentals', {
        tool_id: giveTool.id,
        farmer_id: farmer.id,
        [timeUnit]: Number(days),
        condition_out: conditionOut.trim() || 'Good',
        booking_id: bookingIdParam ? Number(bookingIdParam) : null,
      }, REAL);
      toast('Tool handed over. Collect ₹1,000 deposit.');
      setGiveTool(null);
      setFPhone('');
      setFarmer(null);
      setDays('1');
      setTimeUnit('days');
      if (bookingIdParam) {
        const next = new URLSearchParams(searchParams);
        next.delete('booking');
        setSearchParams(next, { replace: true });
      }
      toolsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not give tool', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleReturn = async (e) => {
    e.preventDefault();
    if (!returnTool?.rental) return;
    setSaving(true);
    try {
      const result = await api('POST', `/tool-rentals/${returnTool.rental.id}/return`, {
        condition_in: conditionIn.trim() || 'Good',
        damage_amount: Number(damageAmount || 0),
      }, REAL);
      setReturnSummary({ toolName: returnTool.name, ...result });
      setReturnTool(null);
      setDamageAmount('0');
      setConditionIn('Good');
      toolsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not return tool', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleFixed = async (tool) => {
    try {
      await api('POST', `/tools/${tool.id}/fixed`, undefined, REAL);
      toast(tr('{name} is ready again', { name: tool.name }));
      toolsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not update tool', 'bad');
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Tool',
      render: (r) => (
        <div className="flex items-center gap-3 text-left">
          <ToolArt kind={r.kind} />
          <div>
            <p className="text-sm font-bold tabular-nums text-brand">{r.code}</p>
            <p className="font-medium text-ink">{r.name}</p>
            <p className="text-xs text-muted">{tr(r.kind)}</p>
          </div>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Status value={r.status} /> },
    {
      key: 'farmer',
      label: 'With farmer',
      render: (r) =>
        r.rental ? (
          <div>
            <p className="text-sm text-ink">{r.rental.farmer?.name}</p>
            <p className="text-xs tabular-nums text-muted">{phone(r.rental.farmer?.phone)}</p>
          </div>
        ) : (
          '—'
        ),
    },
    {
      key: 'due_on',
      label: 'Due date',
      render: (r) => (r.rental ? (r.rental.due_at ? dateTime(r.rental.due_at) : date(r.rental.due_on)) : '—'),
    },
    {
      key: 'late_days',
      label: 'Late',
      align: 'right',
      render: (r) =>
        r.rental?.is_late ? (
          <span className="font-semibold text-bad">
            {r.rental.late_days > 0 ? tr('{n}d late', { n: r.rental.late_days }) : tr('Late')}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      label: 'Action',
      align: 'right',
      render: (r) => {
        if (r.status === 'in') {
          return (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                setGiveTool(r);
              }}
            >
             {tr('Give')}
            </Button>
          );
        }
        if (r.status === 'out') {
          return (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                setReturnTool(r);
              }}
            >
             {tr('Return')}
            </Button>
          );
        }
        return (
          <Button
            onClick={(e) => {
              e.stopPropagation();
              handleFixed(r);
            }}
          >
           {tr('Mark repaired')}
          </Button>
        );
      },
    },
  ];

  const allTools = toolsApi.data || [];
  const kinds = [...new Set(allTools.map((tool) => tool.kind))];
  // For a booking, the tool the farmer asked for comes first
  const wanted = (tool) => Boolean(booking?.tool_name) && tool.name.replace(/\s*#\d+$/, '') === booking.tool_name;
  const shown = allTools
    .filter((tool) => kind === 'all' || tool.kind === kind)
    .sort((a, b) => wanted(b) - wanted(a));

  return (
    <Page title="Small tools">
      {bookingIdParam ? (
        <div className="mb-4 rounded-lg border border-brand bg-card px-4 py-3 text-sm text-ink">
          {tr('Choose an available tool below to hand over for booking {no}.', { no: booking?.booking_no || `#${bookingIdParam}` })}
          {booking?.tool_name ? <strong className="block">{tr('The farmer asked for: {name}', { name: booking.tool_name })}</strong> : null}
        </div>
      ) : null}

      <Tabs
        value={kind}
        onChange={setKind}
        items={[{ value: 'all', label: 'All' }, ...kinds.map((k) => ({ value: k, label: k }))]}
      />

      <Table
        columns={columns}
        rows={shown}
        loading={toolsApi.loading}
        error={toolsApi.error}
        onRetry={toolsApi.reload}
        empty={<Empty title="No tools listed" text="Small tools will appear here once added." />}
      />

      {/* Give Tool Panel */}
      <Panel
        open={Boolean(giveTool)}
        title={giveTool ? tr('Give {name}', { name: `${giveTool.code} ${giveTool.name}` }) : 'Give tool'}
        onClose={() => setGiveTool(null)}
      >
        <form onSubmit={handleGive} className="space-y-4">
          <div className="rounded-lg border border-warn bg-page p-3 text-sm text-ink">
            <strong>{tr('Collect the ₹1,000 refundable deposit before handing over the tool.')}</strong>
            {service ? <span className="block">
              {tr('Rent: {price} per day', { price: money(service.price) })}{' '}
              {service.hour_price ? tr('or {price} per hour', { price: money(service.hour_price) }) : ''}
            </span> : null}
          </div>

          <Input
            label="Farmer phone (10 digits)"
            inputMode="numeric"
            placeholder="9826100011"
            value={fPhone}
            onChange={(e) => setFPhone(typedPhone(e.target.value))}
          />

          {lookupDone && farmer ? (
            <div className="rounded-lg border border-brand bg-page p-3">
              <p className="text-sm font-semibold text-ink">{farmer.name}</p>
              <p className="text-xs text-muted">{farmer.village}</p>
            </div>
          ) : null}
          {lookupDone && !farmer ? (
            <p className="text-sm text-bad">{tr('No farmer found with this phone number.')}</p>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={timeUnit === 'hours' ? 'Number of hours' : 'Number of days'}
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(typedDigits(e.target.value, timeUnit === 'hours' ? 2 : 3))}
            />
            <Select
              label="For"
              value={timeUnit}
              onChange={(e) => setTimeUnit(e.target.value)}
              options={[{ value: 'days', label: 'Days' }, ...(service?.hour_price ? [{ value: 'hours', label: 'Hours' }] : [])]}
            />
          </div>
          <Input
            label="Condition out"
            value={conditionOut}
            onChange={(e) => setConditionOut(e.target.value)}
            placeholder="e.g. Good, full battery"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setGiveTool(null)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={saving}>
             {tr('Confirm handover')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Return Tool Panel */}
      <Panel
        open={Boolean(returnTool)}
        title={returnTool ? tr('Return {name}', { name: returnTool.name }) : 'Return tool'}
        onClose={() => setReturnTool(null)}
      >
        {returnTool?.rental ? (
          <form onSubmit={handleReturn} className="space-y-4">
            <div className="rounded-lg border border-line bg-page p-3 text-sm">
              <p className="font-semibold text-ink">{returnTool.rental.farmer?.name}</p>
              <p className="text-xs text-muted">
                {tr('Taken: {a} · Due: {b}', {
                  a: date(returnTool.rental.taken_on),
                  b: returnTool.rental.due_at ? dateTime(returnTool.rental.due_at) : date(returnTool.rental.due_on),
                })}
              </p>
              {returnTool.rental.late_days > 0 ? (
                <p className="mt-1 text-xs font-medium text-bad">
                  {tr('{n} day(s) late', { n: returnTool.rental.late_days })}
                </p>
              ) : null}
            </div>

            <Input
              label="Condition in"
              value={conditionIn}
              onChange={(e) => setConditionIn(e.target.value)}
              placeholder="Good / Needs cleaning / Broken"
              hint="Write “Broken” to keep the tool aside for repair."
            />
            <Input
              label="Damage amount (₹)"
              type="number"
              min="0"
              value={damageAmount}
              onChange={(e) => setDamageAmount(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setReturnTool(null)}>{tr('Cancel')}</Button>
              <Button kind="main" type="submit" loading={saving}>
               {tr('Complete return')}
              </Button>
            </div>
          </form>
        ) : null}
      </Panel>

      {/* Return Settlement Summary */}
      <Panel
        open={Boolean(returnSummary)}
        title="Return summary"
        onClose={() => setReturnSummary(null)}
      >
        {returnSummary ? (
          <div className="space-y-4">
            <p className="text-sm font-medium text-ink">{tr('{name} returned.', { name: returnSummary.toolName })}</p>
            <dl className="divide-y divide-line rounded-lg border border-line bg-page text-sm">
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted">{tr('Rent')}</dt>
                <dd className="tabular-nums text-ink">{money(returnSummary.rent)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted">
                  {tr('Late fee ({late})', {
                    late: returnSummary.late_hours ? tr('{n} hr', { n: returnSummary.late_hours }) : tr('{n} days', { n: returnSummary.late_days }),
                  })}
                </dt>
                <dd className="tabular-nums text-ink">{money(returnSummary.late_fee)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-muted">{tr('Damage')}</dt>
                <dd className="tabular-nums text-ink">{money(returnSummary.damage)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3 font-semibold">
                <dt className="text-good">{tr('Deposit to give back')}</dt>
                <dd className="tabular-nums text-good">{money(returnSummary.deposit_back)}</dd>
              </div>
              <div className="flex justify-between px-4 py-3 font-semibold">
                <dt className="text-ink">{tr('Added to bill')}</dt>
                <dd className="tabular-nums text-ink">{money(returnSummary.bill_amount)}</dd>
              </div>
            </dl>
            <Button kind="main" className="w-full" onClick={() => setReturnSummary(null)}>
             {tr('Done')}
            </Button>
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
