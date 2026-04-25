// Bridge deliveries + Workers + Handlers + Schedules, compressed into this file.

const T = window.T;

// ─── Bridge deliveries ────────────────────────────────────────────
function BridgeScreen({ onOpenEvent }) {
  const D = window.DATA;
  const [query, setQuery] = React.useState('');
  const [statusF, setStatusF] = React.useState(null);

  const filtered = D.deliveries.filter(d => {
    if (statusF && d.status !== statusF) return false;
    if (query && !`${d.endpoint} ${d.event_type} ${d.tenant}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  // Group by event to show fanout
  const byEvent = {};
  for (const d of filtered) {
    if (!byEvent[d.event_id]) byEvent[d.event_id] = { event_id: d.event_id, event_type: d.event_type, corr_id: d.corr_id, emitted_at: d.emitted_at, deliveries: [] };
    byEvent[d.event_id].deliveries.push(d);
  }
  const groups = Object.values(byEvent).sort((a, b) => b.emitted_at - a.emitted_at);

  // Per-endpoint health
  const byEndpoint = {};
  for (const d of D.deliveries) {
    if (!byEndpoint[d.endpoint]) byEndpoint[d.endpoint] = { endpoint: d.endpoint, name: d.endpoint_name, total: 0, failed: 0, p95: 0, tenant: d.tenant };
    byEndpoint[d.endpoint].total++;
    if (d.status === 'failed') byEndpoint[d.endpoint].failed++;
    byEndpoint[d.endpoint].p95 = Math.max(byEndpoint[d.endpoint].p95, d.latency_ms || 0);
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
          <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Bridge</div>
          <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>outbound deliveries</div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <SearchInput value={query} onChange={setQuery} placeholder="endpoint, event type, tenant…" width={300}/>
          {['completed','running','pending','failed'].map(s => (
            <StatusBadgeButton key={s} status={s} count={D.deliveries.filter(d => d.status === s).length}
              active={statusF === s} onClick={() => setStatusF(statusF === s ? null : s)}/>
          ))}
        </div>
      </div>

      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: '16px 20px', display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20, alignContent: 'start' }}>
        {/* Left: grouped deliveries showing fanout */}
        <div>
          <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 }}>
            By event (fanout)
          </div>
          {groups.map(g => (
            <div key={g.event_id} style={{
              background: T.surface, border: `1px solid ${T.line}`, borderRadius: T.radiusLg,
              marginBottom: 10, overflow: 'hidden',
            }}>
              <div style={{
                padding: '10px 14px', borderBottom: `1px solid ${T.line}`,
                display: 'flex', alignItems: 'center', gap: 10,
                background: T.surface2 + '40',
              }}>
                <ID onClick={() => onOpenEvent(g.event_id)}>{g.event_type}</ID>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>→ {g.deliveries.length} endpoints</span>
                <div style={{ flex: 1 }}/>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                  {fmtAgo(g.emitted_at, D.now)}
                </span>
              </div>
              {g.deliveries.map((d, i) => (
                <div key={d.id} style={{
                  display: 'grid',
                  gridTemplateColumns: '110px 1fr 90px 80px',
                  gap: 10, alignItems: 'center',
                  padding: '8px 14px',
                  borderBottom: i < g.deliveries.length - 1 ? `1px solid ${T.line}` : 'none',
                }}>
                  <StatusBadge status={d.status}/>
                  <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.endpoint}</span>
                    {d.error && <span style={{ fontFamily: T.mono, fontSize: 10, color: T.status.failed.ink }}>{d.error}</span>}
                  </div>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                    {fmtMs(d.latency_ms)}
                  </span>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: d.attempt > 1 ? T.status.failed.ink : T.ink3 }}>
                    att {d.attempt}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Right: endpoint health */}
        <div>
          <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 }}>
            Endpoint health
          </div>
          {Object.values(byEndpoint).map(ep => {
            const failRate = ep.failed / ep.total;
            return (
              <div key={ep.endpoint} style={{
                background: T.surface, border: `1px solid ${T.line}`,
                borderRadius: T.radius, padding: 10, marginBottom: 8,
              }}>
                <div style={{ fontFamily: T.sans, fontSize: 12, fontWeight: 500, color: T.ink, marginBottom: 2 }}>{ep.name}</div>
                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 6 }}>{ep.endpoint}</div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontFamily: T.mono, fontSize: 10.5 }}>
                  <span style={{ color: T.ink2 }}>{ep.total} sent</span>
                  <span style={{ color: ep.failed > 0 ? T.status.failed.ink : T.ink3 }}>{ep.failed} failed</span>
                  <div style={{ flex: 1 }}/>
                  <span style={{ color: T.ink3 }}>{fmtMs(ep.p95)} p95</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Workers view ─────────────────────────────────────────────────
function WorkersScreen({ onGo }) {
  const D = window.DATA;
  const [poolFilter, setPoolFilter] = React.useState(null);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Workers</div>
          <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
            {D.workers.filter(w => w.state === 'busy').length} busy / {D.workers.length} total
          </div>
          <div style={{ flex: 1 }}/>
          <Hand size={14} color={T.ink3}>hover a slot to see the running job</Hand>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>filter:</span>
          {T.poolsOrdered.map(p => (
            <PoolChip key={p} name={p} active={poolFilter === p} onClick={() => setPoolFilter(poolFilter === p ? null : p)}/>
          ))}
        </div>
      </div>

      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
        {D.pools.filter(p => !poolFilter || p.name === poolFilter).map(p => {
          const ws = D.workers.filter(w => w.pool === p.name);
          const meta = T.pools[p.name];
          return (
            <div key={p.name} style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <PoolChip name={p.name} size="md"/>
                <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
                  {ws.filter(w => w.state === 'busy').length}/{ws.length} busy
                </span>
                {ws.some(w => w.stuck) && <Hand size={14} color={T.status.failed.ink}>stuck worker!</Hand>}
              </div>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                gap: 6,
              }}>
                {ws.map(w => <WorkerTile key={w.id} w={w} meta={meta} onGo={onGo}/>)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WorkerTile({ w, meta, onGo }) {
  const busy = w.state === 'busy';
  return (
    <div onClick={() => w.job && onGo('jobs', { focus: w.job })} style={{
      padding: '6px 8px',
      background: busy ? (w.stuck ? T.status.failed.bg + '60' : meta.c + '60') : T.surface,
      border: `1px solid ${busy ? (w.stuck ? T.status.failed.fg : meta.label + '60') : T.line}`,
      borderRadius: T.radius,
      cursor: busy ? 'pointer' : 'default',
      borderLeft: w.reserved ? `3px solid ${meta.label}` : `3px solid transparent`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 2 }}>
        <StatusDot status={busy ? 'running' : 'pending'} size={6} pulse={busy && !w.stuck}/>
        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
          {w.id.slice(-6)}
        </span>
        {w.reserved && <span style={{ fontSize: 8, color: T.ink3 }}>🔒</span>}
        <div style={{ flex: 1 }}/>
        {busy && <span style={{ fontFamily: T.mono, fontSize: 9.5, color: w.stuck ? T.status.failed.ink : T.ink3 }}>{fmtMs(w.age_ms)}</span>}
      </div>
      {busy ? (
        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {w.handler}
        </div>
      ) : (
        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink4 }}>idle</div>
      )}
    </div>
  );
}

// ─── Handlers view ─────────────────────────────────────────────────
function HandlersScreen({ onGo }) {
  const D = window.DATA;
  const [open, setOpen] = React.useState(null);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Handlers</div>
          <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>{D.handlers.length} registered</div>
        </div>
      </div>
      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 180px 110px 80px 80px 80px',
          padding: '8px 20px',
          borderBottom: `1px solid ${T.line2}`,
          background: T.surface2 + '40',
          fontFamily: T.mono, fontSize: 10, color: T.ink3,
          textTransform: 'uppercase', letterSpacing: 0.6, gap: 12,
        }}>
          <div>handler</div><div>event type</div><div>pool</div><div>p50</div><div>runs/1h</div><div>failed</div>
        </div>
        {D.handlers.map(h => (
          <React.Fragment key={h.name}>
            <div onClick={() => setOpen(open === h.name ? null : h.name)} className="hifi-row" style={{
              display: 'grid',
              gridTemplateColumns: '1fr 180px 110px 80px 80px 80px',
              gap: 12, alignItems: 'center',
              padding: '10px 20px',
              borderBottom: `1px solid ${T.line}`, cursor: 'pointer',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>{open === h.name ? '▾' : '▸'}</span>
                <span style={{ fontFamily: T.mono, fontSize: 12, color: T.ink }}>{h.name}</span>
              </div>
              <ID>{h.event_type}</ID>
              <PoolChip name={h.pool}/>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2 }}>{fmtMs(h.p50)}</span>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2 }}>{fmtNum(h.runs_1h)}</span>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: h.failed_1h > 0 ? T.status.failed.ink : T.ink3 }}>
                {h.failed_1h}
              </span>
            </div>
            {open === h.name && (
              <div style={{ padding: '14px 20px 18px 40px', background: T.surface3, borderBottom: `1px solid ${T.line}` }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                  <div>
                    <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>Enqueues</div>
                    {h.enqueues.map(e => (
                      <div key={e} style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, padding: '2px 0' }}>→ {e}</div>
                    ))}
                  </div>
                  <div>
                    <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 600, color: T.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>Latency</div>
                    <KV labelWidth={70} rows={[['p50', fmtMs(h.p50)], ['p95', fmtMs(h.p95)]]}/>
                  </div>
                </div>
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

// ─── Schedules view ───────────────────────────────────────────────
function SchedulesScreen({ onGo }) {
  const D = window.DATA;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Schedules</div>
          <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>{D.schedules.length} cron jobs</div>
        </div>
      </div>
      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 140px 180px 110px 110px 110px 80px',
          padding: '8px 20px',
          borderBottom: `1px solid ${T.line2}`,
          background: T.surface2 + '40',
          fontFamily: T.mono, fontSize: 10, color: T.ink3,
          textTransform: 'uppercase', letterSpacing: 0.6, gap: 12,
        }}>
          <div>schedule</div><div>cron</div><div>handler</div><div>pool</div><div>last run</div><div>next run</div><div>enabled</div>
        </div>
        {D.schedules.map(s => (
          <div key={s.name} className="hifi-row" style={{
            display: 'grid',
            gridTemplateColumns: '1fr 140px 180px 110px 110px 110px 80px',
            gap: 12, alignItems: 'center',
            padding: '10px 20px',
            borderBottom: `1px solid ${T.line}`,
            opacity: s.enabled ? 1 : 0.5,
          }}>
            <span style={{ fontFamily: T.mono, fontSize: 12, color: T.ink }}>{s.name}</span>
            <code style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, background: T.surface3, padding: '1px 6px', borderRadius: 3 }}>{s.cron}</code>
            <ID>{s.handler}</ID>
            <PoolChip name={s.pool}/>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <StatusDot status={s.last_status} size={6}/>
              <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>{fmtAgo(s.last_at, D.now)}</span>
            </div>
            <span style={{ fontFamily: T.mono, fontSize: 10.5, color: s.next_at.getTime() < D.now ? T.status.waiting.ink : T.ink3 }}>
              {s.next_at.getTime() < D.now ? 'due now' : `in ${fmtMs(s.next_at.getTime() - D.now)}`}
            </span>
            <span style={{ fontFamily: T.mono, fontSize: 10.5, color: s.enabled ? T.accent2 : T.ink3 }}>
              {s.enabled ? 'on' : 'off'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { BridgeScreen, WorkersScreen, HandlersScreen, SchedulesScreen });
