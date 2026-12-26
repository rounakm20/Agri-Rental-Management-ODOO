import { useState } from 'react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { ErrorBox, Input, Loading, ToolArt } from '../../components/index.js';
import { HOURS_MAX, typedDigits } from '../../lib/limits.js';
import { money } from '../../lib/format.js';
import { MachineArt, machineKind } from './MachineArt.jsx';
import { serviceDisplayName, serviceUnitText } from './text.js';

function Row({ service, selected, onClick, note, end, lang, ...rest }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full min-h-20 cursor-pointer items-center gap-3 rounded-lg border-2 p-3 text-left transition-colors duration-150 sm:gap-4 sm:p-4 ${
        selected ? 'border-brand bg-butter' : 'border-line bg-card hover:border-brand'
      }`}
      {...rest}
    >
      <MachineArt kind={machineKind(service)} className="w-20 shrink-0 sm:w-24" />
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-ink">{serviceDisplayName(service, lang)}</p>
        <p className="text-sm tabular-nums text-ink">
          {money(service.price)} / {serviceUnitText(service.price_per, lang)}
        </p>
        {note ? <p className="text-xs text-muted">{note}</p> : null}
      </div>
      {end}
    </button>
  );
}

const Tick = ({ on }) => (
  <span
    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 ${on ? 'border-brand bg-brand text-butter' : 'border-line bg-card'}`}
    aria-hidden="true"
  >
    {on ? <Check className="h-5 w-5" /> : null}
  </span>
);

// Step 1 of the rent form: any number of machines and small tools
export function RentItems({ services, toolsApi, machines, tools, onMachine, onHours, onTool, startOpen, lang, t }) {
  const [open, setOpen] = useState(startOpen);
  const chosenTools = Object.values(tools).reduce((sum, n) => sum + n, 0);

  return (
    <div className="space-y-3">
      <p className="text-base text-muted">{t.chooseMany}</p>
      {services.map((service) => {
        if (service.price_per !== 'day') {
          const selected = service.id in machines;
          return (
            <div key={service.id} className="space-y-2">
              <Row
                service={service}
                lang={lang}
                selected={selected}
                onClick={() => onMachine(service.id)}
                aria-pressed={selected}
                note={service.price_per === 'hour' ? t.meterNote : ''}
                end={<Tick on={selected} />}
              />
              {selected && service.price_per === 'hour' ? (
                <div className="rounded-lg border border-line bg-page p-4">
                  <Input
                    label={t.aboutHours}
                    hint={t.aboutHoursHint}
                    inputMode="numeric"
                    placeholder={`1 - ${HOURS_MAX}`}
                    value={machines[service.id]}
                    onChange={(e) => onHours(service.id, typedDigits(e.target.value, 2))}
                  />
                </div>
              ) : null}
            </div>
          );
        }
        return (
          <div key={service.id} className="space-y-2">
            <Row
              service={service}
              lang={lang}
              selected={chosenTools > 0}
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              note={service.hour_price ? `${money(service.hour_price)} / ${t.unitHour} · ${t.depositEach}` : t.depositEach}
              end={
                <span className="flex shrink-0 items-center gap-1 text-base font-semibold text-brand">
                  {chosenTools || ''}
                  <ChevronDown className={`h-6 w-6 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </span>
              }
            />
            {open ? (
              <div className="rounded-lg border border-line bg-page p-3">
                <p className="mb-2 text-base font-medium text-ink">{t.chooseTools}</p>
                {toolsApi.loading ? <Loading text={t.loading} /> : null}
                {toolsApi.error ? <ErrorBox error={toolsApi.error} onRetry={toolsApi.reload} retryLabel={t.tryAgain} /> : null}
                {toolsApi.data?.length === 0 ? <p className="text-base text-muted">{t.noTools}</p> : null}
                <ul className="space-y-2">
                  {(toolsApi.data || []).map((tool) => {
                    const count = tools[tool.name] || 0;
                    return (
                      <li
                        key={tool.name}
                        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card p-2 ${count ? 'border-brand' : 'border-line'}`}
                      >
                        <ToolArt kind={tool.kind} className="h-16 w-16" />
                        <div className="min-w-44 flex-1">
                          <p className="text-base font-semibold text-ink">{t.toolKinds[tool.kind] || tool.name}</p>
                          <p className="text-sm break-words text-muted">{tool.name}</p>
                          <p className="text-xs text-muted">{t.toolUse[tool.kind]}</p>
                        </div>
                        <div className="ml-auto flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onTool(tool.name, count - 1)}
                            disabled={count === 0}
                            aria-label={`${tool.name}: ${t.less}`}
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-line text-brand disabled:cursor-default disabled:opacity-30"
                          >
                            <Minus className="h-5 w-5" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center text-lg font-semibold tabular-nums" aria-live="polite">{count}</span>
                          <button
                            type="button"
                            onClick={() => onTool(tool.name, count + 1)}
                            disabled={count >= tool.total}
                            aria-label={`${tool.name}: ${t.more}`}
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-brand bg-brand text-butter disabled:cursor-default disabled:opacity-30"
                          >
                            <Plus className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
