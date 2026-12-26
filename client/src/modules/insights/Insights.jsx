import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Card,
  Empty,
  ErrorBox,
  Loading,
  Page,
  Status,
  Table,
  Tabs,
} from '../../components/index.js';
import { REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

const TYPE_LABELS = {
  tractor: 'Tractor',
  rotavator: 'Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Harvester',
  straw_reaper: 'Straw Reaper',
};

export function Insights() {
  useAppLang();
  const [days, setDays] = useState('30');
  const [typeFilter, setTypeFilter] = useState('');

  const { data, loading, error, reload } = useApi(`/insights?days=${days}`, REAL);

  const types = useMemo(() => {
    const list = data || [];
    return [...new Set(list.map((r) => r.type).filter(Boolean))];
  }, [data]);

  const rows = useMemo(() => {
    const list = (data || []).filter((r) => !typeFilter || r.type === typeFilter);
    return [...list].sort((a, b) => Number(b.hours_used) - Number(a.hours_used));
  }, [data, typeFilter]);

  const columns = [
    { key: 'name', label: 'Machine', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'type', label: 'Type', render: (r) => tr(TYPE_LABELS[r.type] || r.type) },
    { key: 'days_used', label: 'Days used', align: 'right' },
    { key: 'hours_used', label: 'Hours used', align: 'right' },
    { key: 'label', label: 'Status', render: (r) => <Status value={r.label} /> },
  ];

  return (
    <Page title="Equipment insights">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={days}
            onChange={setDays}
            items={[
              { value: '7', label: '7 days' },
              { value: '30', label: '30 days' },
              { value: '90', label: '90 days' },
            ]}
          />
          <div className="w-full sm:w-52">
            <select
              aria-label={tr('Filter by machine type')}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink md:min-h-10"
            >
              <option value="">{tr('All types')}</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {tr(TYPE_LABELS[t] || t)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Card title={tr('Hours used (last {n} days)', { n: days })}>
          {loading ? <Loading /> : null}
          {error ? <ErrorBox error={error} onRetry={reload} /> : null}
          {!loading && !error && rows.length === 0 ? (
            <Empty title="No usage data" text="Try changing the period or machine type filter." />
          ) : null}
          {!loading && !error && rows.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 40, left: 16, bottom: 8 }}>
                  <CartesianGrid stroke="#E6DFC4" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#47607A', fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fill: '#0B2A47', fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E6DFC4',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="hours_used" name={tr('Hours')} fill="#0F3C65" radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="hours_used" position="right" fill="#0B2A47" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </Card>

        <Table
          columns={columns}
          rows={rows}
          loading={loading}
          error={error}
          onRetry={reload}
          empty={<Empty title="No machines found" text="Try another machine type filter." />}
        />
      </div>
    </Page>
  );
}
