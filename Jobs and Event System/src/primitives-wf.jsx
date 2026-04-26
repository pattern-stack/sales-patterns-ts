// Shared wireframe primitives for the Jobs & Events viewer.
// Lo-fi sketch style + accent colors for pool/status semantics.
// All primitives respect TW.* values (density, palette, live, etc.) from window.

// ─── Palettes (tweakable) ────────────────────────────────────────────
const STATUS_PALETTES = {
  'default': {
    pending:   { bg: '#e6e4de', fg: '#6b6356', hatch: false, slash: false, label: 'pending' },
    running:   { bg: '#b8d4f0', fg: '#274b73', hatch: false, slash: false, label: 'running', pulse: true },
    waiting:   { bg: '#f3d9a4', fg: '#7a5a1f', hatch: false, slash: false, label: 'waiting' },
    completed: { bg: '#b8d9b8', fg: '#355a35', hatch: false, slash: false, label: 'completed' },
    failed:    { bg: '#e8b3b0', fg: '#7a2a27', hatch: false, slash: false, label: 'failed' },
    timed_out: { bg: '#e8b3b0', fg: '#7a2a27', hatch: true,  slash: false, label: 'timed_out' },
    canceled:  { bg: '#cfc9bf', fg: '#56503f', hatch: false, slash: true,  label: 'canceled' },
  },
  'desaturated': {
    pending:   { bg: '#e8e6e0', fg: '#7a7266' },
    running:   { bg: '#cfd8df', fg: '#3d4d5a', pulse: true },
    waiting:   { bg: '#e5dcc8', fg: '#74664a' },
    completed: { bg: '#d4dccf', fg: '#4a5942' },
    failed:    { bg: '#d9c4c2', fg: '#6b3d3a' },
    timed_out: { bg: '#d9c4c2', fg: '#6b3d3a', hatch: true },
    canceled:  { bg: '#cfc9bf', fg: '#56503f', slash: true },
  },
  'highcontrast': {
    pending:   { bg: '#d9d4c9', fg: '#3a342a' },
    running:   { bg: '#6a9fd8', fg: '#0f2a4a', pulse: true },
    waiting:   { bg: '#e6a84e', fg: '#3a2405' },
    completed: { bg: '#6ab36a', fg: '#0f3315' },
    failed:    { bg: '#d46562', fg: '#3a0a08' },
    timed_out: { bg: '#d46562', fg: '#3a0a08', hatch: true },
    canceled:  { bg: '#9a9387', fg: '#1f1b14' , slash: true },
  },
};

const POOL_COLORS = {
  events_inbound:  { c: '#b9c7e8', label: '#2d3d6b', reserved: true,  icon: '→' },
  events_change:   { c: '#c4b9e8', label: '#432d6b', reserved: true,  icon: '↻' },
  events_outbound: { c: '#e8c4b9', label: '#6b432d', reserved: true,  icon: '←' },
  interactive:     { c: '#b9e8c7', label: '#2d6b43', reserved: false },
  batch:           { c: '#e8e0b9', label: '#6b5e2d', reserved: false },
  onboarding:      { c: '#e8b9d9', label: '#6b2d56', reserved: false },
  billing:         { c: '#b9e8e0', label: '#2d6b5e', reserved: false },
};

const POOLS_ORDERED = [
  'events_inbound', 'events_change', 'events_outbound',
  'interactive', 'batch', 'onboarding', 'billing',
];

// ─── Tweak state (global singleton) ──────────────────────────────────
window.TW = window.TW || {};
function useTweaks() {
  const [, force] = React.useState(0);
  React.useEffect(() => {
    const h = () => force(x => x + 1);
    window.addEventListener('tweaks:change', h);
    return () => window.removeEventListener('tweaks:change', h);
  }, []);
  return window.TW;
}

// ─── Status primitives ───────────────────────────────────────────────
function statusStyle(status) {
  const pal = STATUS_PALETTES[window.TW.palette || 'default'] || STATUS_PALETTES.default;
  return pal[status] || pal.pending;
}

function StatusBar({ status, width, height = 12, label, stepsCount, running }) {
  const s = statusStyle(status);
  const tw = window.TW;
  const pulse = s.pulse && tw.live !== false;
  return (
    <div style={{ position: 'relative', width, height,
      background: s.bg, color: s.fg,
      borderRadius: 3,
      border: `1px solid ${s.fg}`,
      backgroundImage: s.hatch ? `repeating-linear-gradient(45deg, transparent 0 4px, ${s.fg}33 4px 5px)` : 'none',
      opacity: s.slash ? 0.6 : 1,
      display: 'flex', alignItems: 'center', overflow: 'hidden',
      fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 10, paddingLeft: 6, paddingRight: 6,
      animation: pulse ? 'pulseBar 1.8s ease-in-out infinite' : 'none',
    }}>
      {s.slash && <div style={{ position: 'absolute', inset: 0, background: `repeating-linear-gradient(-45deg, transparent 0 3px, ${s.fg}55 3px 4px)` }}/>}
      {label && <span style={{ position: 'relative', zIndex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
    </div>
  );
}

function StatusDot({ status, size = 10, title }) {
  const s = statusStyle(status);
  const tw = window.TW;
  const pulse = s.pulse && tw.live !== false;
  return (
    <span title={title || status} style={{
      display: 'inline-block', width: size, height: size, borderRadius: size/2,
      background: s.bg, border: `1px solid ${s.fg}`, verticalAlign: 'middle',
      animation: pulse ? 'pulseDot 1.6s ease-in-out infinite' : 'none',
    }}/>
  );
}

function StatusSwatch({ status, children }) {
  const s = statusStyle(status);
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      background: s.bg, color: s.fg, border: `1px solid ${s.fg}`,
      padding: '1px 6px', borderRadius: 3,
      fontFamily: 'JetBrains Mono, monospace', fontSize: 10,
      backgroundImage: s.hatch ? `repeating-linear-gradient(45deg, transparent 0 4px, ${s.fg}33 4px 5px)` : 'none',
    }}>{children || status}</span>
  );
}

// ─── Pool primitives ─────────────────────────────────────────────────
function PoolChip({ name, small }) {
  const p = POOL_COLORS[name] || { c: '#ddd', label: '#333', reserved: false };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      background: p.c, color: p.label,
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: small ? 9 : 10,
      padding: small ? '0px 4px' : '1px 6px',
      borderRadius: 2,
      border: `1px solid ${p.label}55`,
      backgroundImage: p.reserved ? `repeating-linear-gradient(45deg, transparent 0 3px, ${p.label}22 3px 4px)` : 'none',
    }}>{p.reserved && <span style={{ fontSize: small ? 8 : 9 }}>🔒</span>}{name}</span>
  );
}

function LaneHeader({ pool, rightSlot, small }) {
  const p = POOL_COLORS[pool] || { c: '#ddd', label: '#333', reserved: false };
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6,
      paddingLeft: 6, paddingRight: 6,
      height: small ? 20 : 24,
      borderLeft: `3px solid ${p.label}`,
      background: p.c + '44',
    }}>
      <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: small ? 9 : 11, color: p.label, fontWeight: 600 }}>
        {p.reserved && <span style={{ marginRight: 4 }}>🔒</span>}{pool}
      </span>
      <div style={{ flex: 1 }}/>
      {rightSlot}
    </div>
  );
}

// ─── Sketch frames / boxes ───────────────────────────────────────────
function Box({ children, style = {}, dashed, thick }) {
  return (
    <div style={{
      border: `${thick ? 1.5 : 1}px ${dashed ? 'dashed' : 'solid'} #2a251f`,
      borderRadius: 2,
      background: '#fffdf7',
      ...style,
    }}>{children}</div>
  );
}

function HandLabel({ children, style = {}, size = 14 }) {
  const tw = window.TW;
  return (
    <span style={{
      fontFamily: `${tw.handFont || 'Caveat'}, cursive`,
      fontSize: size,
      color: '#2a251f',
      ...style,
    }}>{children}</span>
  );
}

function Mono({ children, style = {} }) {
  return (
    <span style={{
      fontFamily: 'JetBrains Mono, ui-monospace, monospace',
      fontSize: 10,
      color: '#2a251f',
      ...style,
    }}>{children}</span>
  );
}

// Sketchy annotation arrow (just a straight line + small arrowhead)
function AnnoArrow({ x1, y1, x2, y2, color = '#c96442' }) {
  const dx = x2 - x1, dy = y2 - y1;
  const a = Math.atan2(dy, dx);
  const h = 6;
  return (
    <g stroke={color} fill="none" strokeWidth="1.2" strokeLinecap="round">
      <path d={`M${x1} ${y1} L${x2} ${y2}`} />
      <path d={`M${x2} ${y2} L${x2 - h*Math.cos(a - 0.4)} ${y2 - h*Math.sin(a - 0.4)}`} />
      <path d={`M${x2} ${y2} L${x2 - h*Math.cos(a + 0.4)} ${y2 - h*Math.sin(a + 0.4)}`} />
    </g>
  );
}

// Header strip for mockups (tab-like)
function ScreenChrome({ title, subtitle, right, children, style = {} }) {
  const tw = useTweaks();
  const dark = tw.dark;
  return (
    <div style={{
      height: '100%', width: '100%',
      background: dark ? '#1a1714' : '#fbfaf5',
      color: dark ? '#e8e2d6' : '#2a251f',
      display: 'flex', flexDirection: 'column',
      fontFamily: '-apple-system, system-ui, sans-serif',
      ...style,
    }}>
      <div style={{
        height: 40,
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '0 14px',
        borderBottom: `1px ${dark ? 'solid #33302a' : 'solid #dcd6c8'}`,
        background: dark ? '#16120f' : '#f5f0e0',
      }}>
        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 11, opacity: 0.7 }}>pattern-stack</div>
        <span style={{ opacity: 0.4 }}>/</span>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 11, opacity: 0.5, fontFamily: 'JetBrains Mono, monospace' }}>{subtitle}</div>}
        <div style={{ flex: 1 }}/>
        {right}
      </div>
      <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>{children}</div>
    </div>
  );
}

// Filter bar -- three styles
function FilterBarSimple() {
  return (
    <div style={{ display: 'flex', gap: 6, padding: '8px 14px', borderBottom: '1px dashed #b8b0a0',
      alignItems: 'center', background: '#fcfaf4' }}>
      <Box style={{ padding: '2px 8px', background: '#fff' }}><Mono>pool: any ▾</Mono></Box>
      <Box style={{ padding: '2px 8px', background: '#fff' }}><Mono>status: any ▾</Mono></Box>
      <Box style={{ padding: '2px 8px', background: '#fff' }}><Mono>tenant: all ▾</Mono></Box>
      <Box style={{ padding: '2px 8px', background: '#fff' }}><Mono>scope: any ▾</Mono></Box>
      <div style={{ flex: 1 }}/>
      <Box style={{ padding: '2px 8px', background: '#fff' }}><Mono>last 1h ▾</Mono></Box>
    </div>
  );
}

function CrossFilterChips() {
  return (
    <div style={{ display: 'flex', gap: 6, padding: '8px 14px', borderBottom: '1px dashed #b8b0a0',
      alignItems: 'center', background: '#fcfaf4', flexWrap: 'wrap' }}>
      <HandLabel size={13} style={{ color: '#7a6c55' }}>filtered by:</HandLabel>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4,
        background: '#fff5e4', border: '1px solid #d6a868', padding: '1px 6px', borderRadius: 10 }}>
        <Mono style={{ color: '#6b4a1f' }}>pool = interactive</Mono>
        <span style={{ fontSize: 11, color: '#b38040' }}>×</span>
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4,
        background: '#fff5e4', border: '1px solid #d6a868', padding: '1px 6px', borderRadius: 10 }}>
        <Mono style={{ color: '#6b4a1f' }}>status = failed</Mono>
        <span style={{ fontSize: 11, color: '#b38040' }}>×</span>
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4,
        background: '#fff5e4', border: '1px solid #d6a868', padding: '1px 6px', borderRadius: 10 }}>
        <Mono style={{ color: '#6b4a1f' }}>last 15m</Mono>
      </span>
      <div style={{ flex: 1 }}/>
      <HandLabel size={12} style={{ color: '#7a6c55', fontStyle: 'italic' }}>click any chart to add filter</HandLabel>
    </div>
  );
}

function FacetedSidebar({ width = 150 }) {
  const facet = (title, items) => (
    <div style={{ marginBottom: 12 }}>
      <HandLabel size={13} style={{ color: '#4a3f30', fontWeight: 600 }}>{title}</HandLabel>
      <div style={{ marginTop: 4 }}>
        {items.map(([name, count, checked]) => (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '1px 0' }}>
            <Box style={{ width: 10, height: 10, background: checked ? '#2a251f' : '#fff' }}/>
            <Mono style={{ fontSize: 9.5 }}>{name}</Mono>
            <div style={{ flex: 1 }}/>
            <Mono style={{ fontSize: 9, opacity: 0.5 }}>{count}</Mono>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div style={{ width, borderRight: '1px dashed #b8b0a0', padding: 10, background: '#fcfaf4',
      overflow: 'auto', flexShrink: 0 }}>
      {facet('pool', [
        ['events_inbound', 214, false],
        ['events_change', 1802, true],
        ['events_outbound', 88, false],
        ['interactive', 402, true],
        ['batch', 33, false],
        ['onboarding', 17, false],
      ])}
      {facet('status', [
        ['pending', 42, false],
        ['running', 18, true],
        ['waiting', 3, false],
        ['completed', 2106, false],
        ['failed', 11, true],
        ['timed_out', 2, false],
        ['canceled', 0, false],
      ])}
      {facet('trigger_source', [
        ['manual', 4, false],
        ['schedule', 88, false],
        ['event', 2012, true],
        ['parent', 314, false],
      ])}
      {facet('tenant', [
        ['acme', 1302, true],
        ['globex', 488, false],
        ['initech', 211, false],
      ])}
    </div>
  );
}

// Sparkline (svg path)
function Sparkline({ data, w = 80, h = 20, color = '#556676' }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const r = max - min || 1;
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / r) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <polyline fill="none" stroke={color} strokeWidth="1.2" points={points} />
    </svg>
  );
}

// Mini bar-chart (pending/active/capacity)
function MiniBars({ pending, active, capacity, w = 90, h = 26 }) {
  const max = Math.max(pending, active, capacity, 1);
  const bw = (w - 4) / 3;
  const bar = (v, color, i, label) => {
    const bh = (v / max) * (h - 10);
    return (
      <g key={i}>
        <rect x={i * (bw + 2)} y={h - 8 - bh} width={bw} height={bh} fill={color} stroke="#2a251f" strokeWidth="0.8"/>
        <text x={i * (bw + 2) + bw/2} y={h - 1} fontSize="7" fontFamily="JetBrains Mono" textAnchor="middle" fill="#7a6c55">{label}</text>
      </g>
    );
  };
  return (
    <svg width={w} height={h}>
      {bar(pending, '#e6e4de', 0, 'pnd')}
      {bar(active, '#b8d4f0', 1, 'act')}
      {bar(capacity, '#f5f0e0', 2, 'cap')}
    </svg>
  );
}

// Keyframes + global sketch styles
if (typeof document !== 'undefined' && !document.getElementById('wf-styles')) {
  const s = document.createElement('style');
  s.id = 'wf-styles';
  s.textContent = `
    @keyframes pulseBar { 0%,100% { filter: brightness(1); } 50% { filter: brightness(1.15); } }
    @keyframes pulseDot { 0%,100% { transform: scale(1); } 50% { transform: scale(1.3); opacity: 0.8; } }
    @keyframes dash {
      to { stroke-dashoffset: -12; }
    }
    @keyframes eventTick {
      0% { transform: translateX(-100%); opacity: 0; }
      10% { opacity: 1; }
      90% { opacity: 1; }
      100% { transform: translateX(100%); opacity: 0; }
    }
    .wf-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
    .wf-scroll::-webkit-scrollbar-thumb { background: #d0c8b8; border-radius: 3px; }
    .wf-card-hover:hover { background: #fdf9ec !important; }
  `;
  document.head.appendChild(s);
}

Object.assign(window, {
  POOL_COLORS, POOLS_ORDERED, STATUS_PALETTES,
  useTweaks, statusStyle,
  StatusBar, StatusDot, StatusSwatch,
  PoolChip, LaneHeader,
  Box, HandLabel, Mono, AnnoArrow,
  ScreenChrome, FilterBarSimple, CrossFilterChips, FacetedSidebar,
  Sparkline, MiniBars,
});
