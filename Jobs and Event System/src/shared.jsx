// Shared hi-fi components. Reads from window.T (tokens).

const T = window.T;

// Format helpers
function fmtAgo(d, now) {
  const n = now || Date.now();
  const diff = Math.max(0, (n - d.getTime()) / 1000);
  if (diff < 1) return 'now';
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff/3600)}h ago`;
  return `${Math.floor(diff/86400)}d ago`;
}

function fmtTime(d) {
  return d.toISOString().slice(11, 19) + 'Z';
}

function fmtMs(ms) {
  if (ms == null) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms/1000).toFixed(2)}s`;
  if (ms < 3_600_000) return `${(ms/60_000).toFixed(1)}m`;
  return `${(ms/3_600_000).toFixed(1)}h`;
}

function fmtNum(n) {
  if (n == null) return '—';
  if (n < 1_000) return n.toString();
  if (n < 1_000_000) return `${(n/1000).toFixed(n < 10_000 ? 2 : 1)}k`;
  return `${(n/1_000_000).toFixed(2)}M`;
}

// ─── Pool chip (tile-style, with hatched reserved marker) ─────────────
function PoolChip({ name, size = 'sm', onClick, active }) {
  const p = T.pools[name];
  if (!p) return <code style={{ fontFamily: T.mono, fontSize: 11 }}>{name}</code>;
  const h = size === 'lg' ? 24 : size === 'md' ? 21 : 19;
  const fz = size === 'lg' ? 12 : size === 'md' ? 11 : 10.5;
  return (
    <span onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
      height: h, lineHeight: 1,
      padding: '0 9px',
      background: p.c,
      color: p.label,
      border: `1px solid ${p.label}40`,
      borderRadius: 999,
      fontFamily: T.mono, fontSize: fz, fontWeight: 500,
      backgroundImage: p.reserved
        ? `repeating-linear-gradient(45deg, transparent 0 3px, ${p.label}22 3px 4px)`
        : 'none',
      cursor: onClick ? 'pointer' : 'default',
      boxShadow: active
        ? `inset 0 0 0 1.5px ${p.label}, ${T.chalkInset}`
        : T.chalkInset,
      whiteSpace: 'nowrap',
    }}>
      {p.reserved && <span style={{ fontSize: fz - 2, opacity: 0.7 }}>🔒</span>}
      {name}
    </span>
  );
}

// ─── Status badge ──────────────────────────────────────────────────
function StatusBadge({ status, size = 'sm', withDot = false, label }) {
  const s = T.status[status] || T.status.pending;
  const h = size === 'lg' ? 24 : size === 'md' ? 21 : 19;
  const fz = size === 'lg' ? 12 : size === 'md' ? 11 : 10.5;
  const pulse = status === 'running';
  const hatch = status === 'timed_out';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
      height: h, lineHeight: 1,
      padding: '0 9px',
      background: s.bg,
      color: s.ink,
      border: `1px solid ${s.fg}40`,
      borderRadius: 999,
      fontFamily: T.mono, fontSize: fz, fontWeight: 500,
      backgroundImage: hatch
        ? `repeating-linear-gradient(45deg, transparent 0 4px, ${s.fg}33 4px 5px)`
        : 'none',
      boxShadow: T.chalkInset,
      whiteSpace: 'nowrap',
    }}>
      {withDot && <StatusDot status={status} pulse={pulse} size={6} />}
      {label || status}
    </span>
  );
}

function StatusDot({ status, size = 8, pulse }) {
  const s = T.status[status] || T.status.pending;
  return (
    <span style={{
      display: 'inline-block',
      width: size, height: size, borderRadius: size/2,
      background: s.fg,
      animation: pulse ? 'pulseDot 1.6s ease-in-out infinite' : 'none',
      flexShrink: 0,
    }} />
  );
}

// ─── Mono label (for IDs) ──────────────────────────────────────────
function ID({ children, muted, color, onClick, title }) {
  return (
    <code onClick={onClick} title={title} style={{
      fontFamily: T.mono,
      fontSize: 11,
      color: color || (muted ? T.ink3 : T.ink),
      cursor: onClick ? 'pointer' : 'default',
      textDecoration: onClick ? 'none' : 'none',
      borderBottom: onClick ? `1px dotted ${T.ink3}` : 'none',
    }}>{children}</code>
  );
}

function Hand({ children, size = 16, color = T.accent, style = {} }) {
  return (
    <span style={{
      fontFamily: T.hand,
      fontSize: size,
      color,
      ...style,
    }}>{children}</span>
  );
}

// ─── Card (paper card on warm bg) ──────────────────────────────────
function Card({ children, title, subtitle, right, style = {}, bodyStyle = {}, pad = 16, noPad }) {
  return (
    <div style={{
      background: T.surface,
      border: `1px solid ${T.line}`,
      borderRadius: T.radiusLg,
      boxShadow: T.shadow1,
      overflow: 'hidden',
      ...style,
    }}>
      {title && (
        <div style={{
          padding: '10px 14px',
          borderBottom: `1px solid ${T.line}`,
          display: 'flex', alignItems: 'center', gap: 8,
          background: T.surface2 + '40',
        }}>
          <div style={{ fontFamily: T.sans, fontSize: 13, fontWeight: 600, color: T.ink }}>
            {title}
          </div>
          {subtitle && <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>{subtitle}</div>}
          <div style={{ flex: 1 }}/>
          {right}
        </div>
      )}
      <div style={{ padding: noPad ? 0 : pad, ...bodyStyle }}>{children}</div>
    </div>
  );
}

// ─── Sparkline ─────────────────────────────────────────────────────
function Sparkline({ data, w = 140, h = 36, color = T.ink2, fill, strokeWidth = 1.2, markLast }) {
  const max = Math.max(...data, 1);
  const min = 0;
  const r = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - 2 - ((v - min) / r) * (h - 4);
    return [x, y];
  });
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const areaD = fill ? `${d} L ${w},${h} L 0,${h} Z` : null;
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      {fill && <path d={areaD} fill={fill} />}
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
      {markLast && pts.length && (
        <circle cx={pts[pts.length-1][0]} cy={pts[pts.length-1][1]} r={2.5} fill={color}/>
      )}
    </svg>
  );
}

// ─── Empty state / placeholder ─────────────────────────────────────
function EmptyState({ icon = '◌', title, subtitle }) {
  return (
    <div style={{
      padding: '40px 20px', textAlign: 'center', color: T.ink3,
      fontFamily: T.sans,
    }}>
      <div style={{ fontSize: 28, marginBottom: 6, opacity: 0.4 }}>{icon}</div>
      <div style={{ fontSize: 13, color: T.ink2 }}>{title}</div>
      {subtitle && <div style={{ fontSize: 11, color: T.ink3, marginTop: 4 }}>{subtitle}</div>}
    </div>
  );
}

// ─── Key-value table ───────────────────────────────────────────────
function KV({ rows, labelWidth = 110 }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `${labelWidth}px 1fr`, rowGap: 4, columnGap: 10, fontFamily: T.mono, fontSize: 11.5 }}>
      {rows.map(([k, v], i) => (
        <React.Fragment key={i}>
          <div style={{ color: T.ink3 }}>{k}</div>
          <div style={{ color: T.ink }}>{v}</div>
        </React.Fragment>
      ))}
    </div>
  );
}

// ─── Segmented control ─────────────────────────────────────────────
function Segmented({ options, value, onChange }) {
  return (
    <div style={{
      display: 'inline-flex',
      background: T.surface,
      border: `1px solid ${T.line2}`,
      borderRadius: T.radius,
      padding: 2,
    }}>
      {options.map(o => {
        const active = value === (o.value || o);
        return (
          <button key={o.value || o} onClick={() => onChange(o.value || o)} style={{
            appearance: 'none', border: 'none',
            background: active ? T.accentBg : 'transparent',
            color: active ? T.ink : T.ink2,
            fontFamily: T.sans, fontSize: 11.5, fontWeight: active ? 600 : 500,
            padding: '5px 11px',
            borderRadius: T.radius - 1,
            cursor: 'pointer',
            boxShadow: active ? T.chalkInset : 'none',
          }}>{o.label || o}</button>
        );
      })}
    </div>
  );
}

// ─── Button ────────────────────────────────────────────────────────
function Btn({ children, onClick, variant = 'ghost', size = 'md', style = {}, icon }) {
  const h = size === 'sm' ? 26 : 32;
  const fz = size === 'sm' ? 11.5 : 12.5;
  const variants = {
    primary: { bg: T.accentBg, fg: T.ink, border: T.accent + '66' },
    ghost:   { bg: T.surface, fg: T.ink, border: T.line2 },
    accent:  { bg: T.accentBg, fg: '#7a3e26', border: T.accent + '80' },
    danger:  { bg: T.status.failed.bg, fg: T.status.failed.ink, border: T.status.failed.fg + '80' },
  };
  const v = variants[variant] || variants.ghost;
  return (
    <button onClick={onClick} style={{
      appearance: 'none',
      height: h,
      padding: '0 13px',
      background: v.bg, color: v.fg,
      border: `1px solid ${v.border}`,
      borderRadius: T.radius,
      boxShadow: T.chalkInset,
      fontFamily: T.sans, fontSize: fz, fontWeight: 500,
      display: 'inline-flex', alignItems: 'center', gap: 6,
      cursor: 'pointer',
      ...style,
    }}>
      {icon && <span style={{ fontSize: fz + 1, lineHeight: 1 }}>{icon}</span>}
      {children}
    </button>
  );
}

// ─── Chip (filter chip, removable) ─────────────────────────────────
function FilterChip({ label, value, onRemove }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      height: 26,
      padding: '0 4px 0 10px',
      background: T.surface,
      border: `1px solid ${T.line2}`,
      borderRadius: 999,
      boxShadow: T.chalkInset,
      fontFamily: T.mono, fontSize: 11,
      color: T.ink,
    }}>
      <span style={{ color: T.ink3 }}>{label}:</span>
      <span style={{ color: T.ink }}>{value}</span>
      {onRemove && (
        <button onClick={onRemove} style={{
          appearance: 'none', background: 'transparent', border: 'none',
          color: T.ink3, cursor: 'pointer', padding: 0,
          width: 18, height: 18, borderRadius: 9,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 12, lineHeight: 1,
        }}>×</button>
      )}
    </span>
  );
}

// ─── Big stat (for overview) ───────────────────────────────────────
function BigStat({ label, value, delta, unit, spark, sparkColor, tone }) {
  const toneColor = tone === 'warn' ? T.status.waiting.ink
                  : tone === 'bad'  ? T.status.failed.ink
                  : tone === 'good' ? T.status.completed.ink
                  : T.ink;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3, textTransform: 'uppercase', letterSpacing: 0.6 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <div style={{ fontFamily: T.serif, fontSize: 32, fontWeight: 500, color: toneColor, lineHeight: 1 }}>{value}</div>
        {unit && <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>{unit}</div>}
        {delta != null && (
          <div style={{ fontFamily: T.mono, fontSize: 11, color: delta >= 0 ? T.accent2 : T.status.failed.ink }}>
            {delta >= 0 ? '↑' : '↓'}{Math.abs(delta)}%
          </div>
        )}
      </div>
      {spark && <Sparkline data={spark} w={160} h={28} color={sparkColor || T.ink2} fill={(sparkColor || T.ink2) + '18'} />}
    </div>
  );
}

// ─── Correlation ribbon (tiny stripe showing how far thru a chain) ─
function CorrRibbon({ segments, total = 10, h = 4 }) {
  // segments: [{ status, count }]
  return (
    <div style={{ display: 'flex', gap: 1, height: h, borderRadius: h/2, overflow: 'hidden' }}>
      {segments.map((s, i) => {
        const st = T.status[s.status] || T.status.pending;
        return (
          <div key={i} style={{
            flex: s.count,
            background: st.fg,
          }}/>
        );
      })}
    </div>
  );
}

// ─── Progress bar with micro-segments ──────────────────────────────
function PoolFillBar({ active, reserved, queued, capacity, height = 8 }) {
  const p = T.pools[arguments[0].pool] || { c: T.ink4, label: T.ink2 };
  return null;
}

// A proper pool capacity bar
function CapacityBar({ pool, active, reserved, queued, capacity, height = 10 }) {
  const p = T.pools[pool] || { c: T.ink4, label: T.ink2 };
  const w = 100;
  const reservedPct = (reserved / capacity) * 100;
  const activeOnCapacity = Math.min(1, active / capacity);
  return (
    <div style={{ width: '100%' }}>
      <div style={{
        position: 'relative',
        height,
        background: '#f0ebdb',
        border: `1px solid ${T.line2}`,
        borderRadius: height/2,
        overflow: 'hidden',
      }}>
        {/* Reserved region */}
        {reserved > 0 && (
          <div style={{
            position: 'absolute',
            left: 0, top: 0, bottom: 0,
            width: `${reservedPct}%`,
            backgroundImage: `repeating-linear-gradient(45deg, ${p.label}20 0 3px, transparent 3px 6px)`,
            borderRight: `1px dashed ${p.label}66`,
          }}/>
        )}
        {/* Active fill */}
        <div style={{
          position: 'absolute',
          left: 0, top: 0, bottom: 0,
          width: `${activeOnCapacity * 100}%`,
          background: p.c,
          borderRight: active < capacity ? `1px solid ${p.label}aa` : 'none',
        }}/>
        {/* Queue overhang (dots on right) */}
      </div>
      {queued > 0 && (
        <div style={{
          fontFamily: T.mono, fontSize: 10, color: T.ink3,
          marginTop: 2, textAlign: 'right',
        }}>+{queued} queued</div>
      )}
    </div>
  );
}

// ─── Search input ───────────────────────────────────────────────────
function SearchInput({ value, onChange, placeholder, width = 280, icon = '⌕' }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      height: 32,
      padding: '0 12px',
      background: T.surface,
      border: `1px solid ${T.line2}`,
      borderRadius: 999,
      boxShadow: T.chalkInset,
      width,
    }}>
      <span style={{ color: T.ink3, fontSize: 13 }}>{icon}</span>
      <input
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={{
          flex: 1, appearance: 'none', border: 'none', outline: 'none',
          background: 'transparent',
          fontFamily: T.mono, fontSize: 11.5, color: T.ink,
          minWidth: 0,
        }}
      />
    </div>
  );
}

// ─── Global styles for animations ─────────────────────────────────
if (typeof document !== 'undefined' && !document.getElementById('hifi-styles')) {
  const s = document.createElement('style');
  s.id = 'hifi-styles';
  s.textContent = `
    @keyframes pulseDot { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.4); opacity: 0.6; } }
    @keyframes tickerIn { from { transform: translateY(-8px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
    @keyframes slideInDrawer { from { transform: translateX(24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
    @keyframes shimmer { 0% { background-position: -200px 0; } 100% { background-position: 200px 0; } }
    .hifi-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
    .hifi-scroll::-webkit-scrollbar-track { background: transparent; }
    .hifi-scroll::-webkit-scrollbar-thumb { background: ${T.line2}; border-radius: 4px; }
    .hifi-scroll::-webkit-scrollbar-thumb:hover { background: ${T.ink3}; }
    .hifi-row:hover { background: ${T.surface3} !important; }
    .hifi-row.active { background: ${T.surface2} !important; }
    .hifi-link { color: ${T.accent3}; cursor: pointer; }
    .hifi-link:hover { text-decoration: underline; }
    body { margin: 0; background: ${T.bg}; }
    * { box-sizing: border-box; }
  `;
  document.head.appendChild(s);
}

// ── SideDrawer ──────────────────────────────────────────────
// Resizable + closable right-side drawer wrapper.
// Usage: <SideDrawer storageKey="jeview:job" defaultWidth={520} onClose={fn}>{content}</SideDrawer>
function SideDrawer({ storageKey, defaultWidth = 480, minWidth = 340, maxWidth = 860, onClose, children }) {
  const [width, setWidth] = React.useState(() => {
    if (!storageKey) return defaultWidth;
    const v = parseInt(localStorage.getItem(storageKey) || '', 10);
    return Number.isFinite(v) && v >= minWidth && v <= maxWidth ? v : defaultWidth;
  });
  const [dragging, setDragging] = React.useState(false);

  React.useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      // left-edge handle: width grows as cursor moves left from right edge
      const w = Math.min(maxWidth, Math.max(minWidth, window.innerWidth - e.clientX));
      setWidth(w);
    };
    const onUp = () => {
      setDragging(false);
      setWidth(w => { if (storageKey) localStorage.setItem(storageKey, String(w)); return w; });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [dragging]);

  return (
    <div style={{
      width, flexShrink: 0,
      background: T.surface,
      borderLeft: `1px solid ${T.line}`,
      display: 'flex', flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
      animation: 'slideInDrawer 0.18s ease-out',
      transition: dragging ? 'none' : 'width 0.14s ease',
    }}>
      {/* Resize handle — left edge */}
      <div
        onMouseDown={() => setDragging(true)}
        style={{
          position: 'absolute',
          top: 0, bottom: 0, left: -3,
          width: 6, zIndex: 2,
          cursor: 'col-resize',
          background: dragging ? T.accent + '40' : 'transparent',
          transition: 'background 0.12s ease',
        }}
        onMouseEnter={(e) => { if (!dragging) e.currentTarget.style.background = T.accent + '22'; }}
        onMouseLeave={(e) => { if (!dragging) e.currentTarget.style.background = 'transparent'; }}
      />

      {/* Close button */}
      {onClose && (
        <button onClick={onClose}
          title="Close"
          style={{
            position: 'absolute',
            top: 10, right: 10, zIndex: 3,
            appearance: 'none', background: 'transparent',
            border: `1px solid ${T.line}`, borderRadius: 4,
            width: 26, height: 26,
            color: T.ink3,
            cursor: 'pointer', fontSize: 16, lineHeight: 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: T.sans,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = T.ink3; e.currentTarget.style.color = T.ink; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = T.line; e.currentTarget.style.color = T.ink3; }}
        >×</button>
      )}

      {children}
    </div>
  );
}

Object.assign(window, {
  fmtAgo, fmtTime, fmtMs, fmtNum,
  PoolChip, StatusBadge, StatusDot,
  ID, Hand, Card, Sparkline, EmptyState, KV,
  Segmented, Btn, FilterChip, BigStat, CorrRibbon,
  CapacityBar, SearchInput,
  SideDrawer,
});
