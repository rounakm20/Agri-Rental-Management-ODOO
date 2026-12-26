import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, ErrorBox, Input, Panel, Select, Status, Table, TOOL_KINDS, ToolArt, useToast } from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { number } from '../../lib/format.js';
import { PLACE_MAX, typedDigits } from '../../lib/limits.js';
import { tr } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };
const NEW = 'new';
const EMPTY = { name: '', type: '', type_name: '', price: '', price_per: 'hour', needs_tractor: 'no', current_meter: '', service_every: '' };

export const typeLabel = (type) => {
  const text = String(type).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function MachinesTab() {
  const toast = useToast();
  const machinesApi = useApi('/machines', REAL);
  const typesApi = useApi('/machine-types', REAL);
  const toolsApi = useApi('/tools', REAL);
  const [panel, setPanel] = useState(null); // 'machine', 'tool' or the machine to rename
  const [form, setForm] = useState(EMPTY);
  const [tool, setTool] = useState({ name: '', kind: 'Sprayer', count: '1' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const types = typesApi.data || [];
  const type = form.type || types[0]?.type || NEW;
  const isNew = type === NEW;
  const hasEngine = isNew ? form.needs_tractor === 'no' : types.find((t) => t.type === type)?.engine;
  const renaming = panel && typeof panel === 'object' ? panel : null;

  const bind = (key) => ({ value: form[key], onChange: (e) => setForm((p) => ({ ...p, [key]: e.target.value })) });
  const open = (what) => {
    setError(null);
    setForm(typeof what === 'object' ? { ...EMPTY, name: what.name } : EMPTY);
    setTool({ name: '', kind: 'Sprayer', count: '1' });
    setPanel(what);
  };

  const run = async (work, done) => {
    setSaving(true);
    setError(null);
    try {
      await work();
      toast(done);
      setPanel(null);
    } catch (err) {
      setError(err?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const saveMachine = (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) return setError('Enter the name of the machine.');
    if (renaming) {
      return run(async () => {
        await api('PATCH', `/machines/${renaming.id}`, { name }, REAL);
        machinesApi.reload();
      }, 'Machine updated');
    }
    if (isNew && form.type_name.trim().length < 2) return setError('Enter what kind of machine it is.');
    if (isNew && !(Number(form.price) > 0)) return setError('Enter a price more than 0.');
    const optional = (value) => (value === '' ? null : Number(value));
    return run(async () => {
      await api('POST', '/machines', {
        name,
        ...(isNew
          ? { new_type: { name: form.type_name.trim(), price: Number(form.price), price_per: form.price_per, needs_tractor: form.needs_tractor === 'yes' } }
          : { type }),
        ...(hasEngine ? { current_meter: optional(form.current_meter), service_every: optional(form.service_every) } : null),
      }, REAL);
      machinesApi.reload();
      typesApi.reload();
    }, 'Machine added');
  };

  const saveTool = (e) => {
    e.preventDefault();
    if (tool.name.trim().length < 2) return setError('Enter the name of the tool.');
    return run(async () => {
      await api('POST', '/tools', { name: tool.name.trim(), kind: tool.kind, count: Number(tool.count) }, REAL);
      toolsApi.reload();
    }, 'Tool added');
  };

  const toggle = async (machine) => {
    setBusyId(machine.id);
    try {
      await api('PATCH', `/machines/${machine.id}`, { active: !machine.active }, REAL);
      machinesApi.reload();
    } catch (err) {
      toast(err?.message || 'Could not change the machine', 'bad');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card
        title="Machines"
        actions={<Button kind="main" onClick={() => open('machine')}><Plus className="h-4 w-4" aria-hidden="true" />{tr('Add machine')}</Button>}
      >
        <Table
          rows={machinesApi.data || []}
          loading={machinesApi.loading && !machinesApi.data}
          error={machinesApi.error}
          onRetry={machinesApi.reload}
          empty="No machines yet"
          columns={[
            { key: 'name', label: 'Machine', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
            { key: 'type', label: 'Kind', render: (r) => tr(typeLabel(r.type)) },
            { key: 'current_meter', label: 'Meter', align: 'right', render: (r) => (r.current_meter === null ? '—' : tr('{n} hr', { n: number(r.current_meter, 1) })) },
            { key: 'active', label: 'Status', render: (r) => <Status value={r.active ? 'active' : 'inactive'} /> },
            {
              key: 'actions', label: 'Actions', align: 'right',
              render: (r) => (
                <div className="flex justify-end gap-2">
                  <Button onClick={() => open(r)}>{tr('Rename')}</Button>
                  <Button kind={r.active ? 'danger' : 'plain'} loading={busyId === r.id} onClick={() => toggle(r)}>
                    {r.active ? tr('Remove') : tr('Use again')}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </Card>

      <Card
        title="Small tools"
        actions={<Button kind="main" onClick={() => open('tool')}><Plus className="h-4 w-4" aria-hidden="true" />{tr('Add tool')}</Button>}
      >
        {toolsApi.error ? <ErrorBox error={toolsApi.error} onRetry={toolsApi.reload} /> : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {[...(toolsApi.data || [])].sort((a, b) => a.id - b.id).map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-lg border border-line p-2">
              <ToolArt kind={t.kind} />
              <div className="min-w-0">
                <p className="text-sm font-semibold tabular-nums text-brand">{t.code}</p>
                <p className="text-sm break-words text-ink">{t.name}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">{tr('Write the code, such as T-01, on the real tool. Then it is easy to find the right one.')}</p>
      </Card>

      <Panel open={panel === 'machine' || Boolean(renaming)} title={renaming ? 'Rename machine' : 'Add machine'} onClose={() => setPanel(null)}>
        <form onSubmit={saveMachine} className="space-y-4">
          {renaming ? null : (
            <Select
              label="Kind of machine"
              value={type}
              onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
              options={[
                ...types.map((t) => ({ value: t.type, label: tr('{type} (for {services})', { type: tr(typeLabel(t.type)), services: t.services.split(', ').map((s) => tr(s)).join(', ') }) })),
                { value: NEW, label: '+ A new kind of machine' },
              ]}
            />
          )}
          {!renaming && isNew ? (
            <div className="space-y-4 rounded-lg border border-line bg-page p-4">
              <Input label="Name farmers see" placeholder="e.g. Thresher" maxLength={PLACE_MAX} {...bind('type_name')} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Price (₹)" type="number" min="1" {...bind('price')} />
                <Select label="For each" options={[{ value: 'hour', label: 'Hour' }, { value: 'acre', label: 'Acre' }]} {...bind('price_per')} />
              </div>
              <Select
                label="Does it need a tractor?"
                options={[{ value: 'no', label: 'No, it runs on its own' }, { value: 'yes', label: 'Yes, a tractor pulls or drives it' }]}
                {...bind('needs_tractor')}
              />
              <p className="text-sm text-muted">{tr('Farmers can book it as soon as you save. An operator always goes with it.')}</p>
            </div>
          ) : null}
          <Input label="Name and number plate" placeholder="e.g. Swaraj 744 (MP-09-XY-1234)" maxLength={PLACE_MAX} {...bind('name')} />
          {!renaming && hasEngine ? (
            <div className="grid grid-cols-2 gap-3">
              <Input label="Meter now (optional)" type="number" min="0" step="0.1" {...bind('current_meter')} />
              <Input label="Service every (hours, optional)" type="number" min="1" placeholder="e.g. 250" {...bind('service_every')} />
            </div>
          ) : null}
          {error ? <ErrorBox error={error} /> : null}
          <Button kind="main" type="submit" loading={saving} className="w-full">{tr('Save')}</Button>
        </form>
      </Panel>

      <Panel open={panel === 'tool'} title="Add small tool" onClose={() => setPanel(null)}>
        <form onSubmit={saveTool} className="space-y-4">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink">{tr('Picture')}</legend>
            <div className="grid grid-cols-4 gap-2">
              {TOOL_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={tool.kind === kind}
                  onClick={() => setTool((p) => ({ ...p, kind }))}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 p-2 text-xs font-medium ${
                    tool.kind === kind ? 'border-brand text-brand' : 'border-line text-ink hover:border-brand'
                  }`}
                >
                  <ToolArt kind={kind} />
                  {tr(kind)}
                </button>
              ))}
            </div>
          </fieldset>
          <Input label="Name" placeholder="e.g. Battery Sprayer 16L" maxLength={PLACE_MAX} value={tool.name} onChange={(e) => setTool((p) => ({ ...p, name: e.target.value }))} />
          <Input
            label="How many? (1 to 20)"
            inputMode="numeric"
            hint="Each one gets its own number and code."
            value={tool.count}
            onChange={(e) => setTool((p) => ({ ...p, count: typedDigits(e.target.value, 2) }))}
          />
          {error ? <ErrorBox error={error} /> : null}
          <Button kind="main" type="submit" loading={saving} className="w-full">{tr('Save')}</Button>
        </form>
      </Panel>
    </div>
  );
}
