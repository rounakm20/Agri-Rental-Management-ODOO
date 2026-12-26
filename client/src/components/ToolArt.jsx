// A picture for each kind of small tool, so it is recognised without reading
const MAIN = '#0F3C65';
const SOFT = '#F2D978';
const line = { fill: 'none', stroke: MAIN, strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' };

const SHAPES = {
  Sprayer: (
    <>
      <rect x="22" y="30" width="36" height="52" rx="9" fill={MAIN} />
      <rect x="32" y="20" width="16" height="10" rx="3" fill={MAIN} />
      <rect x="29" y="44" width="22" height="26" rx="4" fill={SOFT} />
      <path d="M58 40 Q76 36 76 56 V74 L68 34" {...line} />
      <g fill={MAIN}><circle cx="62" cy="22" r="2.5" /><circle cx="70" cy="20" r="2.5" /><circle cx="66" cy="13" r="2.5" /></g>
    </>
  ),
  Weeder: (
    <>
      <path d="M14 22 H28 L52 56" {...line} />
      <rect x="40" y="36" width="32" height="24" rx="5" fill={MAIN} />
      <rect x="47" y="42" width="18" height="7" rx="2" fill={SOFT} />
      <circle cx="40" cy="74" r="12" fill={MAIN} /><circle cx="40" cy="74" r="4" fill={SOFT} />
      <path d="M72 58 V84 M72 71 L59 78 M72 71 L85 78 M72 71 L60 63 M72 71 L84 63" {...line} strokeWidth="4" />
    </>
  ),
  Planter: (
    <>
      <path d="M38 14 V40 M62 14 V40 M32 14 H44 M56 14 H68" {...line} />
      <path d="M34 38 H66 L58 66 H42 Z" fill={MAIN} />
      <path d="M42 66 H58 L50 86 Z" fill={SOFT} stroke={MAIN} strokeWidth="3" />
      <path d="M12 86 H36 M64 86 H88" {...line} />
      <path d="M24 86 V74 Q16 74 16 66 Q24 66 24 74 Q24 66 32 66 Q32 74 24 74" {...line} strokeWidth="3" />
    </>
  ),
  Cutter: (
    <>
      <path d="M20 20 L70 72" {...line} />
      <rect x="10" y="10" width="22" height="18" rx="5" fill={MAIN} />
      <path d="M40 54 L56 38" {...line} />
      <circle cx="74" cy="76" r="15" fill={SOFT} stroke={MAIN} strokeWidth="4" strokeDasharray="6 3" />
      <circle cx="74" cy="76" r="4" fill={MAIN} />
    </>
  ),
  Pump: (
    <>
      <rect x="22" y="40" width="42" height="30" rx="6" fill={MAIN} />
      <circle cx="43" cy="55" r="9" fill={SOFT} />
      <path d="M64 50 H80 V70 M34 40 V24 H18" {...line} strokeWidth="8" />
      <path d="M16 76 H70" {...line} />
      <path d="M80 76 q-5 7 0 11 q5 -4 0 -11" fill={MAIN} />
    </>
  ),
  Spade: (
    <>
      <path d="M50 14 V54 M40 14 H60" {...line} strokeWidth="6" />
      <path d="M34 50 H66 V70 Q64 84 50 90 Q36 84 34 70 Z" fill={MAIN} />
      <path d="M50 58 V78" stroke={SOFT} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  Other: (
    <>
      <path d="M36 34 V24 Q36 18 42 18 H58 Q64 18 64 24 V34" {...line} />
      <rect x="14" y="34" width="72" height="46" rx="7" fill={MAIN} />
      <rect x="14" y="52" width="72" height="6" fill={SOFT} />
      <rect x="43" y="47" width="14" height="16" rx="3" fill={SOFT} stroke={MAIN} strokeWidth="3" />
    </>
  ),
};

export const TOOL_KINDS = Object.keys(SHAPES);

export function ToolArt({ kind, className = 'h-14 w-14' }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-butter p-1 ${className}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true" focusable="false">
        {SHAPES[kind] || SHAPES.Other}
      </svg>
    </span>
  );
}
