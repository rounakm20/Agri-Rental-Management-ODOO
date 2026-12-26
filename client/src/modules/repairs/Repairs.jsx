import { useState } from 'react';
import { Plus } from 'lucide-react';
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
  TextArea,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { dateTime, money } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

export function Repairs() {
  useAppLang();
  const toast = useToast();
  const [tab, setTab] = useState('breakdowns');

  const repairsApi = useApi('/repairs', REAL);
  const serviceDueApi = useApi('/service-due', REAL);
  const sparePartsApi = useApi('/spare-parts', REAL);
  const resourcesApi = useApi('/resources', REAL);

  const machines = (resourcesApi.data || []).filter((r) => r.type !== 'operator');

  // Report breakdown
  const [reportOpen, setReportOpen] = useState(false);
  const [repResourceId, setRepResourceId] = useState('');
  const [repNote, setRepNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Fix breakdown
  const [fixingItem, setFixingItem] = useState(null);
  const [fixNote, setFixNote] = useState('');
  const [fixCost, setFixCost] = useState('');

  // Service done
  const [servicingItem, setServicingItem] = useState(null);
  const [svcCost, setSvcCost] = useState('');
  const [svcNote, setSvcNote] = useState('');

  // Edit spare part stock
  const [editingPart, setEditingPart] = useState(null);
  const [partStock, setPartStock] = useState('');

  const handleReportBreakdown = async (e) => {
    e.preventDefault();
    if (!repResourceId || !repNote.trim()) {
      toast('Select a machine and describe the issue', 'bad');
      return;
    }
    setSaving(true);
    try {
      await api('POST', '/breakdowns', {
        resource_id: Number(repResourceId),
        note: repNote.trim(),
      }, REAL);
      toast('Breakdown reported');
      setReportOpen(false);
      setRepNote('');
      repairsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not report breakdown', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleFixBreakdown = async (e) => {
    e.preventDefault();
    if (!fixingItem) return;
    setSaving(true);
    try {
      await api('POST', `/repairs/${fixingItem.id}/fix`, {
        note: fixNote.trim(),
        cost: Number(fixCost || 0),
      }, REAL);
      toast('Marked as fixed');
      setFixingItem(null);
      setFixNote('');
      setFixCost('');
      repairsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not update repair', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleServiceDone = async (e) => {
    e.preventDefault();
    if (!servicingItem) return;
    setSaving(true);
    try {
      await api('POST', '/service-done', {
        resource_id: servicingItem.resource.id,
        cost: Number(svcCost || 0),
        note: svcNote.trim(),
      }, REAL);
      toast('Service marked done');
      setServicingItem(null);
      setSvcCost('');
      setSvcNote('');
      serviceDueApi.reload();
    } catch (err) {
      toast(err.message || 'Could not update service', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePartStock = async (e) => {
    e.preventDefault();
    if (!editingPart) return;
    setSaving(true);
    try {
      await api('PATCH', `/spare-parts/${editingPart.id}`, {
        stock: Number(partStock),
      }, REAL);
      toast('Stock updated');
      setEditingPart(null);
      sparePartsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not update stock', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const breakdownCols = [
    { key: 'resource', label: 'Machine', render: (r) => <span className="font-medium text-ink">{r.resource?.name}</span> },
    { key: 'note', label: 'Problem' },
    { key: 'reported_at', label: 'Reported', render: (r) => dateTime(r.reported_at) },
    { key: 'status', label: 'Status', render: (r) => <Status value={r.status} /> },
    { key: 'cost', label: 'Cost', align: 'right', render: (r) => (r.cost != null ? money(r.cost) : '—') },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (r) =>
        r.status === 'open' ? (
          <Button
            onClick={(e) => {
              e.stopPropagation();
              setFixingItem(r);
            }}
          >
           {tr('Mark fixed')}
          </Button>
        ) : (
          '—'
        ),
    },
  ];

  const serviceCols = [
    { key: 'resource', label: 'Machine', render: (r) => <span className="font-medium text-ink">{r.resource?.name}</span> },
    { key: 'hours_since_service', label: 'Hours since service', align: 'right' },
    { key: 'service_every', label: 'Service every (hrs)', align: 'right' },
    {
      key: 'overdue_by',
      label: 'Status',
      render: (r) =>
        r.overdue_by > 0 ? (
          <span className="font-medium text-bad">{tr('Overdue by {n} hrs', { n: r.overdue_by })}</span>
        ) : (
          <span className="text-good">{tr('OK')}</span>
        ),
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (r) => (
        <Button
          onClick={(e) => {
            e.stopPropagation();
            setServicingItem(r);
          }}
        >
         {tr('Mark done')}
        </Button>
      ),
    },
  ];

  const partCols = [
    { key: 'name', label: 'Part', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    {
      key: 'stock',
      label: 'Stock',
      align: 'right',
      render: (r) => (
        <span className={r.stock <= r.min_stock ? 'font-semibold text-bad' : 'text-ink'}>
          {r.stock}
        </span>
      ),
    },
    { key: 'min_stock', label: 'Min stock', align: 'right' },
    {
      key: 'status',
      label: 'Alert',
      render: (r) =>
        r.stock <= r.min_stock ? (
          <Status value="broken" label="Low stock" />
        ) : (
          <Status value="normal" label="In stock" />
        ),
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (r) => (
        <Button
          onClick={(e) => {
            e.stopPropagation();
            setEditingPart(r);
            setPartStock(String(r.stock));
          }}
        >
         {tr('Edit stock')}
        </Button>
      ),
    },
  ];

  return (
    <Page
      title="Repairs"
      actions={
        <Button kind="main" onClick={() => setReportOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
         {tr('Report breakdown')}
        </Button>
      }
    >
      <div className="space-y-4">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'breakdowns', label: 'Breakdowns' },
            { value: 'service', label: 'Service due' },
            { value: 'parts', label: 'Spare parts' },
          ]}
        />

        {tab === 'breakdowns' ? (
          <Table
            columns={breakdownCols}
            rows={repairsApi.data || []}
            loading={repairsApi.loading}
            error={repairsApi.error}
            onRetry={repairsApi.reload}
            empty={<Empty title="No breakdowns reported" text="All machines are running smoothly." />}
          />
        ) : null}

        {tab === 'service' ? (
          <Table
            columns={serviceCols}
            rows={(serviceDueApi.data || []).map((r) => ({ ...r, id: r.resource.id }))}
            loading={serviceDueApi.loading}
            error={serviceDueApi.error}
            onRetry={serviceDueApi.reload}
            empty={<Empty title="No service items" text="Routine service schedules will show here." />}
          />
        ) : null}

        {tab === 'parts' ? (
          <Table
            columns={partCols}
            rows={sparePartsApi.data || []}
            loading={sparePartsApi.loading}
            error={sparePartsApi.error}
            onRetry={sparePartsApi.reload}
            empty={<Empty title="No spare parts" text="Add spare parts inventory to track low stock." />}
          />
        ) : null}
      </div>

      {/* Report Breakdown Panel */}
      <Panel open={reportOpen} title="Report breakdown" onClose={() => setReportOpen(false)}>
        <form onSubmit={handleReportBreakdown} className="space-y-4">
          <Select
            label="Machine"
            placeholder="Select machine"
            value={repResourceId}
            onChange={(e) => setRepResourceId(e.target.value)}
            options={machines.map((m) => ({ value: String(m.id), label: m.name }))}
          />
          <TextArea
            label="Problem description"
            placeholder="Describe what happened..."
            value={repNote}
            onChange={(e) => setRepNote(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setReportOpen(false)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={saving}>
             {tr('Save report')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Fix Breakdown Panel */}
      <Panel
        open={Boolean(fixingItem)}
        title={fixingItem ? tr('Fix — {name}', { name: fixingItem.resource?.name }) : 'Mark fixed'}
        onClose={() => setFixingItem(null)}
      >
        <form onSubmit={handleFixBreakdown} className="space-y-4">
          <Input
            label="Repair cost (₹)"
            type="number"
            min="0"
            value={fixCost}
            onChange={(e) => setFixCost(e.target.value)}
          />
          <TextArea
            label="Fix note"
            value={fixNote}
            onChange={(e) => setFixNote(e.target.value)}
            placeholder="Parts replaced or work done..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setFixingItem(null)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={saving}>
             {tr('Mark fixed')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Service Done Panel */}
      <Panel
        open={Boolean(servicingItem)}
        title={servicingItem ? tr('Service — {name}', { name: servicingItem.resource?.name }) : 'Service done'}
        onClose={() => setServicingItem(null)}
      >
        <form onSubmit={handleServiceDone} className="space-y-4">
          <Input
            label="Service cost (₹)"
            type="number"
            min="0"
            value={svcCost}
            onChange={(e) => setSvcCost(e.target.value)}
          />
          <TextArea
            label="Note"
            value={svcNote}
            onChange={(e) => setSvcNote(e.target.value)}
            placeholder="Oil changed, filters replaced..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setServicingItem(null)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={saving}>
             {tr('Mark service done')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Edit Spare Part Panel */}
      <Panel
        open={Boolean(editingPart)}
        title={editingPart ? tr('Update stock — {name}', { name: editingPart.name }) : 'Update stock'}
        onClose={() => setEditingPart(null)}
      >
        <form onSubmit={handleSavePartStock} className="space-y-4">
          <Input
            label="New stock quantity"
            type="number"
            min="0"
            value={partStock}
            onChange={(e) => setPartStock(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setEditingPart(null)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={saving}>
             {tr('Save stock')}
            </Button>
          </div>
        </form>
      </Panel>
    </Page>
  );
}
