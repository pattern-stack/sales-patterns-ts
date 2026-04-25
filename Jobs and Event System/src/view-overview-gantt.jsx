// Overview — hero-split: timeline (gantt-per-pool lanes) ↑ pools ↓
// Matches the locked wireframe favourite "00 Hero · timeline ↑ pools ↓".

const T = window.T;

function OverviewGantt({ onOpenCorr, onGo }) {
  const D = window.DATA;
  const [range, setRange] = React.useState('1h');
  const [filters, setFilters] = React.useState([]);

  // ── Jobs as gantt bars, grouped into lanes by pool ──────────────
  const now = D.now;
  const rangeMs = { '15m': 15*60e3, '1h': 60*60e3, '6h': 6*3600e3, '1d': 24*3600e3 }[range];
  const t0 = now - rangeMs;

  // Expand the sparse job list with synthetic runs so the gantt feels inhabited
  // (deterministic, seeded by pool+index).
  const jobsFor = (poolName) => {
    const real = D.jobs.filter(j => j.pool === poolName);
    const synth = [];
    // generate pseudo-runs
    const count = poolName === 'interactive' ? 28
                : poolName === 'events_change' ? 24
                : poolName === 'events_inbound' ? 14
                : poolName === 'batch' ? 6
                : poolName === 'onboarding' ? 8
                : poolName === 'events_outbound' ? 10
                : 11;
    let seed = poolName.length * 13;
    for (let i = 0; i < count; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const r = seed / 0x7fffffff;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const r2 = seed / 0x7fffffff;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const r3 = seed / 0x7fffffff;
      const start = t0 + r * rangeMs * 0.92;
      const durMs = poolName === 'batch'
        ? (500 + r2 * 3500) * 1000
        : poolName === 'onboarding' ? (5 + r2 * 40) * 1000
        : poolName === 'billing' ? (0.1 + r2 * 1.2) * 1000
        : poolName.startsWith('events_') ? (0.03 + r2 * 0.4) * 1000
        : (0.05 + r2 * 1.8) * 1000;
      const status = r3 < 0.03 ? 'failed'
        : r3 < 0.05 ? 'timed_out'
        : r3 < 0.08 ? 'waiting'
        : r3 < 0.15 ? 'running'
        : 'completed';
      synth.push({
        id: `syn_${poolName}_${i}`,
        pool: poolName,
        status,
        started_at: start,
        duration_ms: durMs,
        handler: ['on_event', 'process', 'sync', 'reconcile', 'handle'][i % 5],
        synthetic: true,
      });
    }
    for (const j of real) {
      if (!j.started_at) continue;
      synth.push({
        id: j.id,
        pool: j.pool,
        status: j.status,
        started_at: j.started_at.getTime(),
        duration_ms: j.duration_ms || (j.status === 'running' ? now - j.started_at.getTime() : 200),
        handler: j.handler,
        real: true,
        corr_id: j.corr_id,
      });
    }
    return synth;
  };

  // ── Simple lane packer: assign each job a row-index so they don't overlap
  const pack = (bars) => {
    const rows = []; // rows[r] = array of {start, end}
    bars.sort((a, b) => a.started_at - b.started_at);
    for (const b of bars) {
      const end = b.started_at + b.duration_ms;
      let placed = false;
      for (let r = 0; r < rows.length; r++) {
        const last = rows[r][rows[r].length - 1];
        if (last.end + rangeMs * 0.003 <= b.started_at) {
          b.row = r;
          rows[r].push({ start: b.started_at, end });
          placed = true;
          break;
        }
      }
      if (!placed) {
        b.row = rows.length;
        rows.push([{ start: b.started_at, end }]);
      }
    }
    return { rows: rows.length };
  };

  const laneData = T.poolsOrdered.map(name => {
    const bars = jobsFor(name);
    const { rows } = pack(bars);
    return { name, bars, rows };
  });

  // Stats for the top meta line
  const allBars = laneData.flatMap(l => l.bars);
  const totalRuns = allBars.length * (range === '1h' ? 35 : range === '15m' ? 1 : 140);
  const activeRuns = allBars.filter(b => b.status === 'running').length + 12;
  const failedRuns = allBars.filter(b => b.status === 'failed' || b.status === 'timed_out').length * 3;

  return (
    <div className="hifi-scroll" style={{ height: '100%', overflow: 'auto' }}>
      {/* Cross-filter chips */}
      <div style={{
        padding: '10px 20px',
        borderBottom: `1px solid ${T.line}`,
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        background: T.surface,
      }}>
        <Hand size={14} color={T.ink3}>filtered by:</Hand>
        {filters.length === 0 && (
          <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink4 }}>nothing — all pools, all statuses</span>
        )}
        {filters.map((f, i) => (
          <FilterChip key={i} label={f.k} value={f.v} onRemove={() => setFilters(filters.filter((_, j) => j !== i))}/>
        ))}
        <div style={{ flex: 1 }}/>
        <Hand size={13} color={T.ink4} style={{ fontStyle: 'italic' }}>
          click any bar or tile to add a filter
        </Hand>
      </div>

      {/* ── Timeline section ── */}
      <div style={{ padding: '16px 20px 8px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
          <Hand size={20} color={T.ink} style={{ fontWeight: 600 }}>timeline</Hand>
          <div style={{ flex: 1 }}/>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, fontFamily: T.mono, fontSize: 11, color: T.ink2 }}>
            <span><strong style={{ fontFamily: T.serif, fontSize: 14, fontWeight: 500 }}>{fmtNum(totalRuns)}</strong> runs</span>
            <span><strong style={{ fontFamily: T.serif, fontSize: 14, fontWeight: 500 }}>{activeRuns}</strong> active</span>
            <span style={{ color: failedRuns > 0 ? T.status.failed.ink : T.ink3 }}>
              <strong style={{ fontFamily: T.serif, fontSize: 14, fontWeight: 500 }}>{failedRuns}</strong> failed
            </span>
          </div>
          <Segmented options={[{value:'15m',label:'15m'},{value:'1h',label:'1h'},{value:'6h',label:'6h'},{value:'1d',label:'1d'}]}
            value={range} onChange={setRange}/>
        </div>

        {/* Gantt */}
        <GanttChart laneData={laneData} t0={t0} t1={now} rangeMs={rangeMs}
          onBarClick={(b) => {
            if (b.real && b.corr_id) onOpenCorr(b.corr_id);
            else setFilters([...filters, { k: 'pool', v: b.pool }]);
          }}/>
      </div>

      {/* Divider — chalky dashed */}
      <div style={{
        margin: '12px 20px 8px',
        borderTop: `1.5px dashed ${T.accent}60`,
      }}/>

      {/* ── Pools section ── */}
      <div style={{ padding: '8px 20px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
          <Hand size={20} color={T.ink} style={{ fontWeight: 600 }}>pools</Hand>
          <div style={{ flex: 1 }}/>
          <Hand size={13} color={T.ink3} style={{ fontStyle: 'italic' }}>health at a glance</Hand>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {D.pools.map(p => (
            <PoolMiniCard key={p.name} pool={p}
              onClick={() => onGo('pools', { focus: p.name })}/>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Gantt component ────────────────────────────────────────────────
function GanttChart({ laneData, t0, t1, rangeMs, onBarClick }) {
  const laneLabelW = 120;
  const barH = 10;
  const rowGap = 3;
  const lanePadV = 8;
  const span = t1 - t0;

  return (
    <div style={{
      background: T.surface,
      border: `1px solid ${T.line}`,
      borderRadius: T.radiusLg,
      overflow: 'hidden',
    }}>
      {/* Time axis header */}
      <div style={{
        display: 'grid', gridTemplateColumns: `${laneLabelW}px 1fr`,
        borderBottom: `1px solid ${T.line}`, background: T.surface2 + '30',
      }}>
        <div/>
        <div style={{ position: 'relative', height: 22 }}>
          {[0, 0.25, 0.5, 0.75, 1].map(f => (
            <div key={f} style={{
              position: 'absolute', left: `${f * 100}%`, top: 0, bottom: 0,
              fontFamily: T.mono, fontSize: 9.5, color: T.ink3,
              padding: '4px 6px',
              transform: f === 1 ? 'translateX(-100%)' : f === 0 ? 'none' : 'translateX(-50%)',
            }}>
              {f === 0 ? `-${Math.round(rangeMs/60000)}m` : f === 1 ? 'now' : `-${Math.round(rangeMs/60000*(1-f))}m`}
            </div>
          ))}
        </div>
      </div>

      {/* Lanes */}
      {laneData.map((lane, li) => {
        const laneH = Math.max(1, lane.rows) * (barH + rowGap) + lanePadV * 2;
        const meta = T.pools[lane.name] || {};
        return (
          <div key={lane.name} style={{
            display: 'grid', gridTemplateColumns: `${laneLabelW}px 1fr`,
            borderBottom: li < laneData.length - 1 ? `1px solid ${T.line}` : 'none',
            minHeight: laneH,
          }}>
            <div style={{
              padding: `${lanePadV}px 10px`,
              borderRight: `1px solid ${T.line}`,
              borderLeft: `3px solid ${meta.label || T.ink3}`,
              background: meta.c ? meta.c + '18' : 'transparent',
              display: 'flex', alignItems: 'center', gap: 5,
            }}>
              {meta.reserved && <span style={{ fontSize: 10 }}>🔒</span>}
              <span style={{ fontFamily: T.mono, fontSize: 11, color: meta.label || T.ink2, fontWeight: 500 }}>
                {lane.name}
              </span>
            </div>
            <div style={{
              position: 'relative', padding: `${lanePadV}px 0`,
              backgroundImage: meta.reserved
                ? `repeating-linear-gradient(45deg, transparent 0 8px, ${meta.label}08 8px 9px)`
                : 'none',
            }}>
              {/* vertical gridlines */}
              {[0.25, 0.5, 0.75].map(f => (
                <div key={f} style={{
                  position: 'absolute', left: `${f * 100}%`, top: 0, bottom: 0,
                  borderLeft: `1px dashed ${T.line}`,
                }}/>
              ))}
              {/* bars */}
              {lane.bars.map((b, bi) => {
                const s = T.status[b.status] || T.status.pending;
                const leftPct = Math.max(0, (b.started_at - t0) / span * 100);
                const widthPct = Math.min(100 - leftPct, (b.duration_ms / span) * 100);
                const top = lanePadV + b.row * (barH + rowGap);
                const hatch = b.status === 'timed_out';
                const pulse = b.status === 'running';
                return (
                  <div key={b.id || bi}
                    onClick={() => onBarClick && onBarClick(b)}
                    title={`${b.handler || ''} · ${b.status} · ${fmtMs(b.duration_ms)}`}
                    style={{
                      position: 'absolute',
                      left: `${leftPct}%`,
                      width: `max(4px, ${widthPct}%)`,
                      top, height: barH,
                      background: s.bg,
                      border: `1px solid ${s.fg}`,
                      borderRadius: barH/2,
                      backgroundImage: hatch
                        ? `repeating-linear-gradient(45deg, transparent 0 3px, ${s.fg}44 3px 4px)`
                        : 'none',
                      cursor: 'pointer',
                      animation: pulse ? 'pulseDot 1.8s ease-in-out infinite' : 'none',
                      boxShadow: b.real ? `0 0 0 1px ${T.accent}88` : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Pool mini card (matches the wireframe reference) ────────────────
function PoolMiniCard({ pool: p, onClick }) {
  const meta = T.pools[p.name] || {};
  const fail_pct = p.failed_15m > 0 ? ((p.failed_15m / (p.active + p.queued + 1)) * 100) : 0;
  const failColor = fail_pct > 2 ? T.status.failed.ink : fail_pct > 0.5 ? T.status.waiting.ink : T.ink3;

  // Fake sparkline (per pool)
  const seed = p.name.charCodeAt(0) + p.name.charCodeAt(1);
  const spark = Array.from({ length: 14 }, (_, i) => {
    const x = (seed + i * 7) % 17;
    return 3 + x;
  });

  return (
    <div onClick={onClick} style={{
      background: T.surface,
      border: `1px solid ${T.line}`,
      borderRadius: T.radius + 2,
      padding: '10px 12px',
      cursor: 'pointer',
      boxShadow: T.shadow1,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <PoolChip name={p.name} size="sm"/>
        <div style={{ flex: 1 }}/>
        <span style={{ fontFamily: T.mono, fontSize: 10.5, color: failColor }}>
          {fail_pct.toFixed(1)}%
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontFamily: T.serif, fontSize: 20, fontWeight: 500, color: T.ink }}>
          {p.active}
        </span>
        <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
          /{p.cap}
        </span>
        <div style={{ flex: 1 }}/>
        <Sparkline data={spark} w={54} h={18}
          color={meta.label || T.ink3}
          strokeWidth={1.1}/>
      </div>
    </div>
  );
}

window.OverviewGantt = OverviewGantt;
