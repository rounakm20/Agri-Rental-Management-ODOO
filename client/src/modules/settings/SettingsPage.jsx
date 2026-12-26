import { useState } from 'react';
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Input,
  Loading,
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
import { isName, isPhone, NAME_MAX, typedDigits, typedName, typedPhone } from '../../lib/limits.js';
import { cleanPhone, date as formatDate, money, phone as formatPhone, todayISO } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';
import { MachinesTab } from './MachinesTab.jsx';
import { StartPin } from './StartPin.jsx';

const REAL = { real: REAL_STAFF_BOOKINGS };

// There is only one owner, so nobody else can get that role
const ROLE_OPTIONS = [
  { value: 'staff', label: 'Staff' },
  { value: 'operator', label: 'Operator' },
];

const EXPENSE_KINDS = [
  { value: 'emi', label: 'EMI' },
  { value: 'wages', label: 'Wages' },
  { value: 'repair', label: 'Repair' },
  { value: 'other', label: 'Other' },
];

function UsersTab() {
  const toast = useToast();
  const usersApi = useApi('/users', REAL);
  const pinApi = useApi('/start-pin', REAL);
  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', role: 'operator', pin: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', phone: '', role: 'operator', pin: '' });
    setError(null);
    setPanelOpen(true);
  };

  const openEdit = (user) => {
    setEditing(user);
    setForm({ name: user.name, phone: user.phone, role: user.role, pin: '' });
    setError(null);
    setPanelOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const cleaned = cleanPhone(form.phone);
    if (!isName(form.name.trim())) return setError(tr('Enter a name of 2 to {n} letters, without numbers.', { n: NAME_MAX }));
    if (!isPhone(cleaned)) return setError('Enter a correct 10-digit mobile number.');
    // Nobody has to type a PIN if there is a common one
    const needsPin = !editing && !pinApi.data?.is_set;
    if ((form.pin || needsPin) && !/^\d{4,6}$/.test(form.pin)) return setError('Enter a PIN of 4 to 6 digits.');

    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const body = { name: form.name.trim(), phone: cleaned };
        if (editing.role !== 'owner') body.role = form.role;
        if (form.pin) body.pin = form.pin;
        await api('PATCH', `/users/${editing.id}`, body, REAL);
        toast('User updated');
      } else {
        await api('POST', '/users', {
          name: form.name.trim(),
          phone: cleaned,
          role: form.role,
          active: true,
          ...(form.pin ? { pin: form.pin } : null),
        }, REAL);
        toast(form.pin ? 'Person added. Tell them their number and PIN.' : 'Person added. They log in with the starting PIN.');
      }
      setPanelOpen(false);
      await usersApi.reload();
    } catch (err) {
      setError(err?.message || 'Could not save user');
    } finally {
      setSaving(false);
    }
  };

  const resetPin = async () => {
    setSaving(true);
    setError(null);
    try {
      await api('PATCH', `/users/${editing.id}`, { reset_pin: true }, REAL);
      toast(tr('{name} can log in with the starting PIN again', { name: editing.name }));
      setPanelOpen(false);
      await usersApi.reload();
    } catch (err) {
      setError(err?.message || 'Could not reset the PIN');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (user) => {
    setTogglingId(user.id);
    try {
      await api('PATCH', `/users/${user.id}`, { active: !user.active }, REAL);
      toast(user.active ? 'User deactivated' : 'User activated');
      await usersApi.reload();
    } catch (err) {
      toast(err?.message || 'Could not update user', 'bad');
    } finally {
      setTogglingId(null);
    }
  };

  const columns = [
    { key: 'name', label: 'Name' },
    {
      key: 'phone',
      label: 'Phone',
      render: (row) => <span className="tabular-nums">{formatPhone(row.phone)}</span>,
    },
    {
      key: 'role',
      label: 'Role',
      render: (row) => <span className="capitalize">{tr(row.role)}</span>,
    },
    {
      key: 'active',
      label: 'Status',
      render: (row) => (
        <div>
          <Status value={row.active ? 'active' : 'inactive'} />
          {row.must_change_pin ? <p className="text-xs text-warn">{tr('Has not chosen an own PIN yet')}</p> : null}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Button kind="plain" onClick={() => openEdit(row)}>
            {row.role === 'owner' ? tr('Edit') : tr('Edit / PIN')}
          </Button>
          {row.role === 'owner' ? null : (
            <Button
              kind={row.active ? 'danger' : 'plain'}
              loading={togglingId === row.id}
              onClick={() => toggleActive(row)}
            >
              {row.active ? tr('Deactivate') : tr('Activate')}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
    <Card
      title="Users"
      actions={
        <Button kind="main" onClick={openAdd}>
         {tr('Add people')}
        </Button>
      }
    >
      <Table
        columns={columns}
        rows={usersApi.data || []}
        loading={usersApi.loading}
        error={usersApi.error}
        onRetry={usersApi.reload}
        empty={
          <Empty
            title="No users yet"
            text="Add staff or operators so they can log in with phone and PIN."
            action={
              <Button kind="main" onClick={openAdd}>
               {tr('Add people')}
              </Button>
            }
          />
        }
      />

      <Panel
        open={panelOpen}
        title={editing ? tr('Edit {name}', { name: editing.name }) : 'Add people'}
        onClose={() => setPanelOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Name"
            value={form.name}
            maxLength={NAME_MAX}
            onChange={(e) => setForm((p) => ({ ...p, name: typedName(e.target.value) }))}
          />
          <Input
            label="Phone (10 digits)"
            type="tel"
            inputMode="numeric"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: typedPhone(e.target.value) }))}
          />
          {editing?.role === 'owner' ? null : (
            <Select
              label="Role"
              options={ROLE_OPTIONS}
              value={form.role}
              onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            />
          )}
          {editing?.role === 'owner' ? null : (
            <Input
              label={editing ? 'New PIN, if they forgot it (optional)' : pinApi.data?.is_set ? 'PIN (optional)' : 'PIN'}
              inputMode="numeric"
              autoComplete="off"
              value={form.pin}
              onChange={(e) => setForm((p) => ({ ...p, pin: typedDigits(e.target.value, 6) }))}
              hint={
                !editing && pinApi.data?.is_set
                  ? 'Leave it empty to use the starting PIN. They choose their own at the first login.'
                  : '4 to 6 digits, not 1234 or 1111. They choose their own at the first login.'
              }
            />
          )}
          {error ? <ErrorBox error={error} /> : null}
          <Button kind="main" type="submit" loading={saving} className="w-full">
           {tr('Save')}
          </Button>
          {editing && editing.role !== 'owner' && pinApi.data?.is_set ? (
            <div className="space-y-2 border-t border-line pt-4">
              <p className="text-sm text-muted">{tr('Forgot the PIN? This logs them out and gives the starting PIN again.')}</p>
              <Button className="w-full" loading={saving} onClick={resetPin}>
               {tr('Reset to the starting PIN')}
              </Button>
            </div>
          ) : null}
        </form>
      </Panel>
    </Card>
    <StartPin pinApi={pinApi} />
    </div>
  );
}

function PricesTab() {
  const toast = useToast();
  const servicesApi = useApi('/services', REAL);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  const savePrice = async (service) => {
    const raw = drafts[service.id] ?? String(service.price);
    const price = Number(raw);
    if (!Number.isFinite(price) || price <= 0) {
      toast('Enter a price more than 0', 'bad');
      return;
    }
    const hourPrice = Number(drafts[`${service.id}:hour`] ?? service.hour_price);
    if (service.price_per === 'day' && !(hourPrice > 0)) {
      toast('Enter a price per hour more than 0', 'bad');
      return;
    }
    setSavingId(service.id);
    try {
      await api('PATCH', `/services/${service.id}`, { price, ...(service.price_per === 'day' ? { hour_price: hourPrice } : null) }, REAL);
      toast(tr('{name} updated', { name: tr(service.name) }));
      await servicesApi.reload();
    } catch (err) {
      toast(err?.message || 'Could not update price', 'bad');
    } finally {
      setSavingId(null);
    }
  };

  if (servicesApi.loading) return <Loading />;
  if (servicesApi.error) {
    return <ErrorBox error={servicesApi.error} onRetry={servicesApi.reload} />;
  }

  const services = servicesApi.data || [];

  return (
    <Card title="Prices">
      {services.length === 0 ? (
        <Empty title="No services found" text="Services appear here once configured." />
      ) : (
        <div className="divide-y divide-line">
          {services.map((service) => (
            <div
              key={service.id}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-end sm:justify-between"
            >
              <div>
                <h3 className="text-base font-semibold text-ink">{tr(service.name)}</h3>
                <p className="text-sm text-muted">
                  {tr('Now: {price} per {unit}', { price: money(service.price), unit: tr(service.price_per) })}
                  {service.hour_price ? tr(', {price} per hour', { price: money(service.hour_price) }) : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                {service.price_per === 'day' ? (
                  <div className="w-36">
                    <Input
                      label="Price (₹ / hour)"
                      type="number"
                      min="1"
                      step="1"
                      value={drafts[`${service.id}:hour`] ?? String(service.hour_price ?? '')}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [`${service.id}:hour`]: e.target.value }))}
                    />
                  </div>
                ) : null}
                <div className="w-36">
                  <Input
                    label={tr('Price (₹ / {unit})', { unit: tr(service.price_per) })}
                    type="number"
                    min="1"
                    step="1"
                    value={drafts[service.id] ?? String(service.price)}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [service.id]: e.target.value }))
                    }
                  />
                </div>
                <Button
                  kind="plain"
                  loading={savingId === service.id}
                  onClick={() => savePrice(service)}
                >
                 {tr('Save')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function LandUnitsTab() {
  const toast = useToast();
  const unitsApi = useApi('/land-units', REAL);
  const [panelOpen, setPanelOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ district: '', unit: '', acres_per_unit: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmKey, setConfirmKey] = useState(null);
  const [deletingKey, setDeletingKey] = useState(null);

  const openAdd = () => {
    setIsEditing(false);
    setForm({ district: '', unit: '', acres_per_unit: '' });
    setError(null);
    setPanelOpen(true);
  };

  const openEdit = (row) => {
    setIsEditing(true);
    setForm({
      district: row.district,
      unit: row.unit,
      acres_per_unit: String(row.acres_per_unit),
    });
    setError(null);
    setPanelOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const acres = Number(form.acres_per_unit);
    if (!form.district.trim()) return setError('District is required.');
    if (!form.unit.trim()) return setError('Unit is required.');
    if (!Number.isFinite(acres) || acres <= 0) {
      return setError('Acres per unit must be more than 0.');
    }

    setSaving(true);
    setError(null);
    try {
      await api('PUT', '/land-units', {
        district: form.district.trim(),
        unit: form.unit.trim().toLowerCase(),
        acres_per_unit: acres,
      }, REAL);
      toast('Land unit saved');
      setPanelOpen(false);
      await unitsApi.reload();
    } catch (err) {
      setError(err?.message || 'Could not save land unit');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    const key = `${row.district}:${row.unit}`;
    setDeletingKey(key);
    try {
      await api(
        'DELETE',
        `/land-units/${encodeURIComponent(row.district)}/${encodeURIComponent(row.unit)}`,
        undefined,
        REAL
      );
      toast('Land unit deleted');
      setConfirmKey(null);
      await unitsApi.reload();
    } catch (err) {
      toast(err?.message || 'Could not delete land unit', 'bad');
    } finally {
      setDeletingKey(null);
    }
  };

  const rows = (unitsApi.data || []).map((u) => ({
    ...u,
    id: `${u.district}:${u.unit}`,
  }));

  const columns = [
    { key: 'district', label: 'District' },
    { key: 'unit', label: 'Unit', render: (r) => <span className="capitalize">{tr(r.unit)}</span> },
    {
      key: 'acres_per_unit',
      label: 'Acres per unit',
      align: 'right',
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => {
        const confirming = confirmKey === row.id;
        return (
          <div className="flex justify-end gap-2">
            <Button kind="plain" onClick={() => openEdit(row)}>
             {tr('Edit')}
            </Button>
            {confirming ? (
              <>
                <Button
                  kind="danger"
                  loading={deletingKey === row.id}
                  onClick={() => handleDelete(row)}
                >
                 {tr('Confirm delete')}
                </Button>
                <Button kind="plain" onClick={() => setConfirmKey(null)}>
                 {tr('Cancel')}
                </Button>
              </>
            ) : (
              <Button kind="danger" onClick={() => setConfirmKey(row.id)}>
               {tr('Delete')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <Card
      title="Land units"
      actions={
        <Button kind="main" onClick={openAdd}>
         {tr('Add land unit')}
        </Button>
      }
    >
      <Table
        columns={columns}
        rows={rows}
        loading={unitsApi.loading}
        error={unitsApi.error}
        onRetry={unitsApi.reload}
        empty={
          <Empty
            title="No land units yet"
            text="Add district conversion rates so farmers can convert bigha to acres."
            action={
              <Button kind="main" onClick={openAdd}>
               {tr('Add land unit')}
              </Button>
            }
          />
        }
      />

      <Panel
        open={panelOpen}
        title={isEditing ? 'Edit land unit' : 'Add land unit'}
        onClose={() => setPanelOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="District"
            placeholder="e.g. Indore"
            disabled={isEditing}
            value={form.district}
            onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
          />
          <Input
            label="Unit"
            placeholder="e.g. bigha"
            disabled={isEditing}
            value={form.unit}
            onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
          />
          <Input
            label="Acres per unit"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="e.g. 0.62"
            value={form.acres_per_unit}
            onChange={(e) => setForm((p) => ({ ...p, acres_per_unit: e.target.value }))}
          />
          {error ? <ErrorBox error={error} /> : null}
          <Button kind="main" type="submit" loading={saving} className="w-full">
           {tr('Save')}
          </Button>
        </form>
      </Panel>
    </Card>
  );
}

function ExpensesTab() {
  const toast = useToast();
  const resourcesApi = useApi('/resources', REAL);
  const [form, setForm] = useState({
    resource_id: '',
    kind: 'emi',
    amount: '',
    spent_on: todayISO(),
    note: '',
  });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState([]);

  const machineOptions = (resourcesApi.data || [])
    .filter((r) => r.type !== 'operator')
    .map((r) => ({ value: String(r.id), label: r.name }));

  const activeResourceId = form.resource_id || machineOptions[0]?.value || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!activeResourceId) return setError('Select a machine.');
    if (!Number.isFinite(amount) || amount <= 0) return setError('Enter an amount more than 0.');
    if (!form.spent_on) return setError('Choose a date.');

    setSaving(true);
    setError(null);
    try {
      await api('POST', '/expenses', {
        resource_id: Number(activeResourceId),
        kind: form.kind,
        amount,
        spent_on: form.spent_on,
        note: form.note.trim(),
      }, REAL);
      const machineLabel =
        machineOptions.find((m) => m.value === activeResourceId)?.label || activeResourceId;
      setAdded((prev) => [
        {
          id: Date.now(),
          machine: machineLabel,
          kind: form.kind,
          amount,
          spent_on: form.spent_on,
          note: form.note.trim(),
        },
        ...prev,
      ]);
      setForm((prev) => ({ ...prev, amount: '', note: '' }));
      toast('Expense saved');
    } catch (err) {
      setError(err?.message || 'Could not save expense');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card title="Add expense">
        {resourcesApi.loading ? <Loading /> : null}
        {resourcesApi.error ? (
          <ErrorBox error={resourcesApi.error} onRetry={resourcesApi.reload} />
        ) : null}
        {!resourcesApi.loading && !resourcesApi.error ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Machine"
                options={machineOptions}
                value={activeResourceId}
                onChange={(e) => setForm((p) => ({ ...p, resource_id: e.target.value }))}
              />
              <Select
                label="Expense type"
                options={EXPENSE_KINDS}
                value={form.kind}
                onChange={(e) => setForm((p) => ({ ...p, kind: e.target.value }))}
              />
              <Input
                label="Amount (₹)"
                type="number"
                min="1"
                step="1"
                value={form.amount}
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
              />
              <Input
                label="Date"
                type="date"
                max={todayISO()}
                value={form.spent_on}
                onChange={(e) => setForm((p) => ({ ...p, spent_on: e.target.value }))}
              />
            </div>
            <TextArea
              label="Note (optional)"
              placeholder="e.g. December tractor loan EMI"
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
            />
            {error ? <ErrorBox error={error} /> : null}
            <div>
              <Button kind="main" type="submit" loading={saving}>
               {tr('Save expense')}
              </Button>
            </div>
          </form>
        ) : null}
      </Card>

      {added.length > 0 ? (
        <Card title="Added this session">
          <Table
            columns={[
              { key: 'spent_on', label: 'Date', render: (r) => formatDate(r.spent_on) },
              { key: 'machine', label: 'Machine' },
              { key: 'kind', label: 'Type', render: (r) => <span className="uppercase">{tr(r.kind)}</span> },
              { key: 'note', label: 'Note', render: (r) => r.note || '—' },
              { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount) },
            ]}
            rows={added}
          />
        </Card>
      ) : null}
    </div>
  );
}

export function SettingsPage() {
  useAppLang();
  const [tab, setTab] = useState('users');

  return (
    <Page title="Settings" subtitle="Manage team logins, machines, rates, land conversions and machine expenses.">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'users', label: 'Users' },
          { value: 'machines', label: 'Machines' },
          { value: 'prices', label: 'Prices' },
          { value: 'land_units', label: 'Land units' },
          { value: 'expenses', label: 'Expenses' },
        ]}
      />

      {tab === 'users' ? <UsersTab /> : null}
      {tab === 'machines' ? <MachinesTab /> : null}
      {tab === 'prices' ? <PricesTab /> : null}
      {tab === 'land_units' ? <LandUnitsTab /> : null}
      {tab === 'expenses' ? <ExpensesTab /> : null}
    </Page>
  );
}
