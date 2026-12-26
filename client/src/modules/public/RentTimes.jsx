import { Input, ToolArt } from '../../components/index.js';
import { money } from '../../lib/format.js';
import { DAYS_MAX, HOURS_MAX, typedDigits } from '../../lib/limits.js';
import { MachineArt, machineKind } from './MachineArt.jsx';
import { serviceDisplayName } from './text.js';

// How long one machine or tool is wanted. value is { time, unit }.
function TimeWanted({ value, onChange, label, hint, error, prices, t }) {
  const byHour = value.unit === 'hours';
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 items-end gap-2">
        <Input
          label={label}
          inputMode="numeric"
          placeholder={`1 - ${byHour ? HOURS_MAX : DAYS_MAX}`}
          value={value.time}
          onChange={(e) => onChange({ ...value, time: typedDigits(e.target.value, byHour ? 2 : 3) })}
        />
        <div className="grid grid-cols-2 gap-1" role="group" aria-label={label}>
          {[['hours', t.unitHour], ['days', t.unitDay]].filter(([unit]) => !prices || prices[unit]).map(([unit, name]) => (
            <button
              key={unit}
              type="button"
              aria-pressed={value.unit === unit}
              onClick={() => onChange({ ...value, unit })}
              className={`min-h-12 cursor-pointer rounded-lg border px-1 text-sm leading-tight font-semibold md:min-h-10 ${
                value.unit === unit ? 'border-brand bg-brand text-butter' : 'border-line bg-card text-ink hover:border-brand'
              }`}
            >
              {name}
              {prices ? <span className="block text-xs font-normal tabular-nums">{money(prices[unit])}</span> : null}
            </button>
          ))}
        </div>
      </div>
      {error ? <p className="text-sm text-bad" role="alert">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

// In the date step: how long each chosen machine and tool is wanted
export function RentTimes({ chosenMachines, machines, chosenTools, toolService, toolKind, onMachineTime, onToolTime, timeErrors, lang, t }) {
  const row = 'space-y-3 rounded-lg border border-line bg-page p-4';
  return (
    <section className="space-y-3">
      <h3 className="text-base font-semibold text-ink">{t.howLongTitle}</h3>
      <ul className="space-y-3">
        {chosenMachines.map((service) => (
          <li key={service.id} className={row}>
            <div className="flex items-center gap-3">
              <MachineArt kind={machineKind(service)} className="w-16 shrink-0" />
              <p className="text-base font-semibold text-ink">{serviceDisplayName(service, lang)}</p>
            </div>
            <TimeWanted
              value={machines[service.id]}
              onChange={(next) => onMachineTime(service.id, next)}
              label={t.howLongOptional}
              hint={service.price_per === 'hour' ? t.aboutHoursHint : t.acreTimeHint}
              error={timeErrors[service.id]}
              t={t}
            />
          </li>
        ))}
        {chosenTools.map(([name, tool]) => (
          <li key={name} className={row}>
            <div className="flex items-center gap-3">
              <ToolArt kind={toolKind(name)} />
              <p className="text-base font-semibold break-words text-ink">
                {name}{tool.count > 1 ? ` × ${tool.count}` : ''}
              </p>
            </div>
            <TimeWanted
              value={tool}
              onChange={(next) => onToolTime(name, next)}
              label={t.howLong}
              hint={tool.unit === 'hours' ? t.hoursHint : undefined}
              error={timeErrors[name]}
              prices={{ hours: toolService.hour_price, days: toolService.price }}
              t={t}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
