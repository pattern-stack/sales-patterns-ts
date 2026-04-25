// Pool board — tile grid per pool, showing capacity + live slot strip.

const T = window.T;

function PoolsScreen({ focusName, onGo }) {
  const D = window.DATA;
  const [focus, setFocus] = React.useState(focusName || null);

  React.useEffect(() => { if (focusName) setFocus(focusName); }, [focusName]);

  const selected = focus ? D.pools.find(p => p.name === focus) : null;

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0, padding: '20px 24px', overflow: 'auto' }} className="hifi-scroll">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 16 }}>
          <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Pools</div>
          <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
            {D.pools.length} pools · {D.pools.reduce((a, p) => a + p.cap, 0)} slots
          </div>
          <div style={{ flex: 1 }}/>
          <Hand size={15} color={T.ink3}>
            🔒 reserved pools can't be starved by user jobs
          </Hand>
        </div>

        {/* Reserved vs user split */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>
            Reserved (event-handling)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {D.pools.filter(p => T.pools[p.name]?.reserved).map(p => (
              <PoolTile key={p.name} pool={p} active={focus === p.name} onClick={() => setFocus(p.name)} workers={D.workers.filter(w => w.pool === p.name)}/>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>
            User pools
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
            {D.pools.filter(p => !T.pools[p.name]?.reserved).map(p => (
              <PoolTile key={p.name} pool={p} active={focus === p.name} onClick={() => setFocus(p.name)} workers={D.workers.filter(w => w.pool === p.name)}/>
            ))}
          </div>
        </div>
      </div>

      {selected && <PoolDetail pool={selected} onClose={() => setFocus(null)} onGo={onGo}/>}
    </div>
  );
}

function PoolTile({ pool: p, active, onClick, workers }) {
  const meta = T.pools[p.name] || {};
  const hot = p.active / p.cap > 0.9;

  return (
    <div onClick={onClick} style={{
      background: T.surface,
      border: `1px solid ${active ? meta.label : T.line}`,
      borderRadius: T.radiusLg,
      padding: 14,
      cursor: 'pointer',
      boxShadow: active ? T.shadow2 : T.shadow1,
      borderLeft: `4px solid ${meta.label || T.ink}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <PoolChip name={p.name} size="md"/>
        <div style={{ flex: 1 }}/>
        {hot && <Hand size={14} color={T.status.failed.ink}>saturated!</Hand>}
        <span style={{ fontFamily: T.mono, fontSize: 11, color: hot ? T.status.failed.ink : T.ink2 }}>
          {p.active}/{p.cap}
        </span>
      </div>

      {/* Slot strip */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 10, flexWrap: 'wrap' }}>
        {workers.map(w => (
          <div key={w.id} title={`${w.id} · ${w.state}${w.job ? ' · ' + w.job : ''}`} style={{
            width: 10, height: 14,
            background: w.state === 'busy'
              ? (w.stuck ? T.status.failed.bg : meta.c)
              : w.reserved ? meta.c + '40' : T.surface3,
            border: `1px solid ${w.state === 'busy' ? meta.label : T.line2}`,
            borderRadius: 1,
            backgroundImage: w.reserved && w.state === 'idle'
              ? `repeating-linear-gradient(45deg, transparent 0 2px, ${meta.label}40 2px 3px)`
              : 'none',
          }}/>
        ))}
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <MiniStat label="queued" value={p.queued} tone={p.queued > 4 ? 'warn' : null}/>
        <MiniStat label="p50 lag" value={fmtMs(p.lag_p50)}/>
        <MiniStat label="failed 15m" value={p.failed_15m} tone={p.failed_15m > 0 ? 'bad' : null}/>
      </div>

      {meta.reserved && (
        <div style={{
          marginTop: 10, paddingTop: 8, borderTop: `1px dashed ${T.line2}`,
          fontFamily: T.mono, fontSize: 10, color: T.ink3,
          display: 'flex', alignItems: 'center', gap: 4,
        }}>
          <span>🔒</span> {p.reserved} reserved · {p.cap - p.reserved} burst
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value, tone }) {
  const color = tone === 'warn' ? T.status.waiting.ink
             : tone === 'bad'  ? T.status.failed.ink
             : T.ink;
  return (
    <div>
      <div style={{ fontFamily: T.mono, fontSize: 9.5, color: T.ink3, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontFamily: T.mono, fontSize: 13, color, marginTop: 1 }}>{value}</div>
    </div>
  );
}

function PoolDetail({ pool: p, onClose, onGo }) {
  const D = window.DATA;
  const meta = T.pools[p.name];
  const workers = D.workers.filter(w => w.pool === p.name);
  const runningJobs = D.jobs.filter(j => j.pool === p.name && j.status === 'running');
  const recent = D.jobs.filter(j => j.pool === p.name).slice(0, 12);

  return (
    <SideDrawer storageKey="jeview:drawer-pool" defaultWidth={440} onClose={onClose}>
      <div style={{
        padding: '16px 20px',
        borderBottom: `1px solid ${T.line}`,
        borderLeft: `4px solid ${meta.label}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PoolChip name={p.name} size="lg"/>
          <div style={{ flex: 1 }}/>
        </div>
        {meta.reserved && <div style={{ fontFamily: T.hand, fontSize: 15, color: T.ink3, marginTop: 6 }}>🔒 reserved — cannot be starved</div>}
      </div>

      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: 20 }}>
        <Section title="Capacity">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <MiniStat label="capacity" value={p.cap}/>
            <MiniStat label="active" value={p.active}/>
            <MiniStat label="queued" value={p.queued} tone={p.queued > 4 ? 'warn' : null}/>
            <MiniStat label="reserved" value={p.reserved || 0}/>
          </div>
          <div style={{ marginTop: 12 }}>
            <CapacityBar pool={p.name} active={p.active} reserved={p.reserved} queued={p.queued} capacity={p.cap} height={14}/>
          </div>
        </Section>

        <Section title="Latency">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <MiniStat label="p50" value={fmtMs(p.lag_p50)}/>
            <MiniStat label="p95" value={fmtMs(p.lag_p95)}/>
            <MiniStat label="failed 15m" value={p.failed_15m} tone={p.failed_15m > 0 ? 'bad' : null}/>
          </div>
        </Section>

        <Section title={`Running now · ${runningJobs.length}`}>
          {runningJobs.map(j => <JobRowMini key={j.id} job={j} onClick={() => onGo('jobs', { focus: j.id })}/>)}
          {runningJobs.length === 0 && <EmptyLine>nothing running</EmptyLine>}
        </Section>

        <Section title="Recent runs">
          {recent.map(j => <JobRowMini key={j.id} job={j} onClick={() => onGo('jobs', { focus: j.id })}/>)}
        </Section>
      </div>
    </SideDrawer>
  );
}

Object.assign(window, { PoolsScreen });
