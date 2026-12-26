// Flat machine drawings in the two brand colours. No image files, so they load instantly on slow phones.
// `onDark` swaps the colours for Midnight Blue backgrounds.
function palette(onDark) {
  return onDark
    ? { main: '#FFF2BA', cut: '#0F3C65', soft: '#F2D978', glass: '#3A6288' }
    : { main: '#0F3C65', cut: '#FFF2BA', soft: '#F2D978', glass: '#FFFFFF' };
}

function Wheel({ x, y, r, c }) {
  const lug = r > 40 ? 10 : 7;
  return (
    <g>
      <circle cx={x} cy={y} r={r - lug / 2} fill={c.main} />
      <g className="wheel">
        <circle
          cx={x}
          cy={y}
          r={r - lug / 2}
          fill="none"
          stroke={c.main}
          strokeWidth={lug}
          strokeDasharray={`${lug * 1.3} ${lug * 0.7}`}
        />
        <circle cx={x} cy={y} r={r * 0.58} fill={c.soft} />
        <circle cx={x} cy={y} r={r * 0.4} fill={c.main} />
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <circle
            key={deg}
            cx={x + r * 0.27 * Math.cos((deg * Math.PI) / 180)}
            cy={y + r * 0.27 * Math.sin((deg * Math.PI) / 180)}
            r={r * 0.045}
            fill={c.cut}
          />
        ))}
        <circle cx={x} cy={y} r={r * 0.12} fill={c.cut} />
      </g>
    </g>
  );
}

function TractorShape({ c }) {
  return (
    <>
      {/* Rotavator behind the tractor */}
      <path d="M96 176 L150 168 M96 206 L150 198" stroke={c.main} strokeWidth="7" strokeLinecap="round" />
      <path d="M34 222 Q36 176 78 176 H100 V222 Z" fill={c.main} />
      <path d="M46 208 Q50 188 78 188 H88 V208 Z" fill={c.soft} />
      {[42, 60, 78, 96].map((x) => (
        <path key={x} d={`M${x} 222 v18 q0 12 -12 14`} fill="none" stroke={c.main} strokeWidth="6" strokeLinecap="round" />
      ))}

      {/* Exhaust */}
      <path d="M352 122 V66 q0 -8 10 -8" fill="none" stroke={c.main} strokeWidth="9" strokeLinecap="round" />

      {/* Cabin */}
      <path d="M176 60 H286 L304 140 V176 H168 Z" fill={c.main} />
      <path d="M190 74 H232 V136 H184 Z" fill={c.glass} />
      <path d="M244 74 H276 L290 136 H244 Z" fill={c.glass} />
      <rect x="160" y="44" width="142" height="18" rx="9" fill={c.main} />

      {/* Bonnet */}
      <path d="M286 122 H408 Q432 122 434 146 V204 H286 Z" fill={c.main} />
      <path d="M306 138 H414 V150 H306 Z" fill={c.soft} />
      <path d="M322 166 h52 M322 178 h52 M322 190 h52" stroke={c.cut} strokeWidth="4" strokeLinecap="round" />
      <circle cx="420" cy="166" r="7" fill={c.cut} />
      <path d="M250 204 H420 V218 H250 Z" fill={c.main} />

      {/* Mudguard gap keeps the rear wheel readable against the cabin */}
      <circle cx="196" cy="188" r="80" fill={c.cut} />
      <path d="M112 176 A85 85 0 0 1 281 180" fill="none" stroke={c.main} strokeWidth="9" strokeLinecap="round" />
      <circle cx="398" cy="218" r="47" fill={c.cut} />
      <Wheel x={196} y={188} r={72} c={c} />
      <Wheel x={398} y={218} r={42} c={c} />
    </>
  );
}

function SeedDrillShape({ c }) {
  const tubes = [128, 176, 224, 272, 320, 368];
  return (
    <>
      <path d="M394 176 H452 M452 164 V188" stroke={c.main} strokeWidth="9" strokeLinecap="round" />
      <path d="M94 74 H404 L380 146 H118 Z" fill={c.main} />
      <rect x="84" y="58" width="330" height="18" rx="9" fill={c.main} />
      <path d="M122 92 H376 L370 110 H128 Z" fill={c.soft} />
      <rect x="92" y="166" width="314" height="16" rx="4" fill={c.main} />
      {tubes.map((x) => (
        <g key={x}>
          <path d={`M${x} 146 V212`} stroke={c.main} strokeWidth="8" />
          <path d={`M${x - 10} 204 H${x + 10} L${x - 4} 242 Z`} fill={c.main} />
          <ellipse cx={x + 12} cy={236} rx="3.5" ry="5.5" fill={c.soft} />
          <ellipse cx={x + 18} cy={250} rx="3.5" ry="5.5" fill={c.soft} />
        </g>
      ))}
      <circle cx="78" cy="208" r="57" fill={c.cut} />
      <Wheel x={78} y={208} r={52} c={c} />
    </>
  );
}

function HarvesterShape({ c }) {
  return (
    <>
      {/* Unloading pipe */}
      <path d="M212 92 L70 46 V64" fill="none" stroke={c.main} strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
      {/* Body */}
      <path d="M48 112 Q48 84 78 84 H268 V212 H92 Q48 212 48 170 Z" fill={c.main} />
      <path d="M72 108 H246 V122 H72 Z" fill={c.soft} />
      <path d="M72 142 h54 M72 156 h54 M72 170 h54" stroke={c.cut} strokeWidth="4" strokeLinecap="round" />
      {/* Cabin */}
      <path d="M256 58 H326 L342 146 V194 H256 Z" fill={c.main} />
      <path d="M270 74 H314 L326 138 H270 Z" fill={c.glass} />
      <rect x="248" y="44" width="92" height="16" rx="8" fill={c.main} />
      {/* Feeder and cutting head */}
      <path d="M318 178 L386 220 V246 H362 L304 214 Z" fill={c.main} />
      <path d="M376 212 H400 V242 H452 L460 254 H376 Z" fill={c.main} />
      <g fill="none" stroke={c.main} strokeWidth="6" strokeLinecap="round">
        <circle cx="426" cy="196" r="33" />
        <path d="M426 163 V229 M393 196 H459 M403 173 L449 219 M449 173 L403 219" strokeWidth="4.5" />
      </g>
      <circle cx="426" cy="196" r="8" fill={c.soft} />
      <circle cx="238" cy="206" r="59" fill={c.cut} />
      <circle cx="92" cy="224" r="41" fill={c.cut} />
      <Wheel x={238} y={206} r={54} c={c} />
      <Wheel x={92} y={224} r={36} c={c} />
    </>
  );
}

function ToolsShape({ c }) {
  return (
    <>
      {/* Spade */}
      <path d="M96 62 V178" stroke={c.main} strokeWidth="11" strokeLinecap="round" />
      <path d="M76 56 H116" stroke={c.main} strokeWidth="11" strokeLinecap="round" />
      <path d="M64 170 H128 V212 Q124 244 96 260 Q68 244 64 212 Z" fill={c.main} />
      <path d="M96 186 V234" stroke={c.soft} strokeWidth="6" strokeLinecap="round" />
      {/* Sprayer */}
      <path d="M296 116 Q360 92 362 160 V188" fill="none" stroke={c.main} strokeWidth="8" strokeLinecap="round" />
      <path d="M362 184 L330 64" stroke={c.main} strokeWidth="8" strokeLinecap="round" />
      <path d="M318 62 L342 56" stroke={c.main} strokeWidth="10" strokeLinecap="round" />
      <g fill={c.soft}>
        <circle cx="318" cy="42" r="4.5" />
        <circle cx="334" cy="34" r="4.5" />
        <circle cx="302" cy="30" r="4.5" />
        <circle cx="322" cy="18" r="4.5" />
      </g>
      <rect x="206" y="62" width="42" height="22" rx="6" fill={c.main} />
      <rect x="176" y="82" width="122" height="178" rx="22" fill={c.main} />
      <rect x="196" y="126" width="82" height="92" rx="10" fill={c.soft} />
      <path d="M237 144 C254 166 258 176 258 184 A21 21 0 0 1 216 184 C216 176 220 166 237 144 Z" fill={c.main} />
      {/* Hoe */}
      <path d="M424 258 V84" stroke={c.main} strokeWidth="11" strokeLinecap="round" />
      <path d="M430 66 H404 Q382 72 376 116 L402 118 Q404 94 430 92 Z" fill={c.main} />
    </>
  );
}

function OtherShape({ c }) {
  return (
    <>
      {/* A towed machine with an inlet on top and an outlet at the back */}
      <path d="M150 40 H290 L258 96 H182 Z" fill={c.main} />
      <path d="M176 54 H264 L254 72 H186 Z" fill={c.soft} />
      <rect x="112" y="94" width="230" height="110" rx="14" fill={c.main} />
      <rect x="140" y="118" width="96" height="60" rx="8" fill={c.soft} />
      <path d="M262 126 h54 M262 144 h54 M262 162 h54" stroke={c.cut} strokeWidth="5" strokeLinecap="round" />
      <path d="M112 130 L52 160 V186 L112 176 Z" fill={c.main} />
      <path d="M342 184 H440 M440 170 V200" stroke={c.main} strokeWidth="10" strokeLinecap="round" />
      <circle cx="180" cy="212" r="47" fill={c.cut} />
      <circle cx="284" cy="212" r="47" fill={c.cut} />
      <Wheel x={180} y={212} r={42} c={c} />
      <Wheel x={284} y={212} r={42} c={c} />
    </>
  );
}

const SHAPES = {
  other: OtherShape,
  tractor: TractorShape,
  seed_drill: SeedDrillShape,
  harvester: HarvesterShape,
  tools: ToolsShape,
};

export function machineKind(service) {
  const name = String(service?.name || '').toLowerCase();
  if (name.includes('seed')) return 'seed_drill';
  if (name.includes('harvester')) return 'harvester';
  if (name.includes('tool') || service?.price_per === 'day') return 'tools';
  if (name.includes('tractor')) return 'tractor';
  return 'other'; // a kind the owner added
}

export function MachineArt({ kind = 'tractor', onDark = false, className = '' }) {
  const Shape = SHAPES[kind] || TractorShape;
  return (
    <svg viewBox="0 0 480 262" className={className} aria-hidden="true" focusable="false">
      <Shape c={palette(onDark)} />
    </svg>
  );
}
