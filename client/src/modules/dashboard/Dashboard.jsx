import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Loading,
  Page,
  Stat,
  Table,
  Tabs,
} from '../../components/index.js';
import { REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { money } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

function downloadCSV(period, data) {
  if (!data) return;
  const rows = [
    ['Section', 'Name', 'Income', 'Cost', 'Hours / Pending'],
    ['Summary', period, data.income, data.cost, `Pending: ${data.pending} | Jobs: ${data.jobs_done}`],
    ...(data.by_machine || []).map((m) => ['Machine', m.name, m.income, m.cost, m.hours_used]),
    ...(data.by_village || []).map((v) => ['Village Pending', v.village, '', '', v.pending]),
  ];
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dharti-dashboard-${period}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function Dashboard() {
  useAppLang();
  const navigate = useNavigate();
  const [period, setPeriod] = useState('season');
  const { data, loading, error, reload } = useApi(`/dashboard?period=${period}`, REAL);

  const machineCols = [
    { key: 'name', label: 'Machine', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'hours_used', label: 'Hours', align: 'right' },
    { key: 'income', label: 'Income', align: 'right', render: (r) => money(r.income) },
    { key: 'cost', label: 'Cost', align: 'right', render: (r) => money(r.cost) },
    {
      key: 'profit',
      label: 'Net',
      align: 'right',
      render: (r) => (
        <span className={`font-medium ${r.income < r.cost ? 'text-bad' : 'text-good'}`}>
          {money((r.income || 0) - (r.cost || 0))}
        </span>
      ),
    },
  ];

  const villageCols = [
    { key: 'village', label: 'Village', render: (r) => <span className="font-medium text-ink">{r.village}</span> },
    {
      key: 'pending',
      label: 'Pending money',
      align: 'right',
      render: (r) => <span className="font-semibold text-warn">{money(r.pending)}</span>,
    },
  ];

  return (
    <Page
      title="Dashboard"
      actions={
        <Button kind="main" disabled={!data} onClick={() => downloadCSV(period, data)}>
          <Download className="h-4 w-4" aria-hidden="true" />
          {tr('Download CSV')}
        </Button>
      }
    >
      <div className="space-y-6">
        <Tabs
          value={period}
          onChange={setPeriod}
          items={[
            { value: 'today', label: 'Today' },
            { value: 'week', label: 'This week' },
            { value: 'season', label: 'This season' },
          ]}
        />

        {loading ? <Loading /> : null}
        {error ? <ErrorBox error={error} onRetry={reload} /> : null}

        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Income" value={money(data.income)} />
              <Stat label="Cost" value={money(data.cost)} />
              <Stat label="Pending money" value={money(data.pending)} />
              <Stat label="Jobs done" value={String(data.jobs_done)} />
            </div>

            <Card title="Income and cost by machine">
              {data.by_machine?.length ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.by_machine} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                      <CartesianGrid stroke="#E6DFC4" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: '#0B2A47', fontSize: 12 }} />
                      <YAxis tick={{ fill: '#47607A', fontSize: 12 }} />
                      <Tooltip
                        formatter={(val) => money(val)}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E6DFC4',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="income" name={tr('Income')} fill="#0F3C65" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="cost" name={tr('Cost')} fill="#C98A1B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <Empty title="No machine data" text="Completed jobs will appear here." />
              )}
            </Card>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Card title="Machine summary">
                  <Table
                    columns={machineCols}
                    rows={data.by_machine || []}
                    empty={<Empty title="No machines" />}
                  />
                </Card>
              </div>

              <div>
                <Card title="Pending by village">
                  <p className="mb-3 text-xs text-muted">{tr('Click a village to view due bills.')}</p>
                  <Table
                    columns={villageCols}
                    rows={data.by_village || []}
                    keyField="village"
                    onRowClick={(row) => navigate(`/app/bills?village=${encodeURIComponent(row.village)}`)}
                    empty={<Empty title="All paid!" text="No pending balances right now." />}
                  />
                </Card>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </Page>
  );
}
