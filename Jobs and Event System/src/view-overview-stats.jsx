// Overview (stats variant): BigStats + live ticker + correlation chains + pool health.

const T = window.T;

function OverviewStats({ onOpenCorr, onGo }) {
  const D = window.DATA;

  const totalEvents1h = D.events.length * 180;
  const jobsCompleted1h = D.jobs.filter(j => j.status === 'completed').length * 210;
  const jobsFailed1h = D.jobs.filter(j => j.status === 'failed' || j.status === 'timed_out').length * 9;
  const jobsRunning = D.jobs.filter(j => j.status === 'running').length + 63;

  const ticker = D.events.slice(0, 10);

  const corrGroups = {};
  for (const e of D.events) {
    if (!corrGroups[e.corr_id]) corrGroups[e.corr_id] = { corr_id: e.corr_id, events: [], jobs: [], tenant: e.tenant };
    corrGroups[e.corr_id].events.push(e);
  }
  for (const j of D.jobs) {
    if (corrGroups[j.corr_id]) corrGroups[j.corr_id].jobs.push(j);
  }
  const activeChains = Object.values(corrGroups)
    .filter(g => g.jobs.length > 1 || g.jobs.some(j => j.status === 'running' || j.status === 'waiting'))
    .sort((a, b) => b.jobs.length - a.jobs.length)
    .slice(0, 4);

  return (
    <div className="hifi-scroll" style={{ height: '100%', overflow: 'auto', padding: '20px 24px' }}>
      {/* Big stats */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 16,
      }}>
        <Card pad={14}>
          <BigStat label="events last 1h" value={fmtNum(totalEvents1h)} delta={+8}
            spark={D.series.events_total} sparkColor={T.status.running.fg}/>
        </Card>
        <Card pad={14}>
          <BigStat label="jobs completed" value={fmtNum(jobsCompleted1h)} delta={+3}
            spark={D.series.jobs_completed} sparkColor={T.status.completed.fg} tone="good"/>
        </Card>
        <Card pad={14}>
          <BigStat label="jobs failed" value={fmtNum(jobsFailed1h)} delta={-12} tone="bad"
            spark={D.series.jobs_failed} sparkColor={T.status.failed.fg}/>
        </Card>
        <Card pad={14}>
          <BigStat label="running now" value={fmtNum(jobsRunning)} unit="jobs"
            spark={D.series.events_total.map(v => v * 0.3)} sparkColor={T.ink3}/>
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1.1fr 0.9fr', gap: 14 }}>
        {/* Live ticker */}
        <Card title="Live events" subtitle="last 60s" noPad
          right={<span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.accent2, display: 'flex', alignItems: 'center', gap: 4 }}><StatusDot status="running" pulse size={6}/> streaming</span>}>
          <div className="hifi-scroll" style={{ maxHeight: 340, overflow: 'auto' }}>
            {ticker.map((e, i) => (
              <div key={e.id} className="hifi-row"
                onClick={() => onGo('events', { focus: e.id })}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 14px',
                  borderBottom: i < ticker.length - 1 ? `1px solid ${T.line}` : 'none',
                  cursor: 'pointer',
                  animation: i === 0 ? 'tickerIn 0.4s ease-out' : 'none',
                }}>
                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, width: 56, flexShrink: 0 }}>
                  {fmtAgo(e.emitted_at, D.now)}
                </span>
                <PoolChip name={e.pool_entered}/>
                <ID>{e.type}</ID>
                <div style={{ flex: 1 }}/>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                  {e.tenant}/{e.scope}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Active correlation chains */}
        <Card title="Active correlation chains" subtitle={`${activeChains.length} in flight`} noPad>
          {activeChains.map((g, i) => {
            const completed = g.jobs.filter(j => j.status === 'completed').length;
            const running = g.jobs.filter(j => j.status === 'running').length;
            const waiting = g.jobs.filter(j => j.status === 'waiting' || j.status === 'pending').length;
            const failed = g.jobs.filter(j => j.status === 'failed' || j.status === 'timed_out').length;
            return (
              <div key={g.corr_id} className="hifi-row"
                onClick={() => onOpenCorr(g.corr_id)}
                style={{
                  padding: '12px 14px',
                  borderBottom: i < activeChains.length - 1 ? `1px solid ${T.line}` : 'none',
                  cursor: 'pointer',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <ID>{g.corr_id}</ID>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>· {g.tenant}</span>
                  <div style={{ flex: 1 }}/>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                    {g.events.length} events · {g.jobs.length} jobs
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 2, height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: 6 }}>
                  {completed > 0 && <div style={{ flex: completed, background: T.status.completed.fg }}/>}
                  {running > 0 && <div style={{ flex: running, background: T.status.running.fg, animation: 'pulseDot 1.6s ease-in-out infinite' }}/>}
                  {waiting > 0 && <div style={{ flex: waiting, background: T.status.waiting.fg }}/>}
                  {failed > 0 && <div style={{ flex: failed, background: T.status.failed.fg }}/>}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {g.jobs.slice(0, 10).map(j => (
                    <span key={j.id} title={`${j.handler} · ${j.status}`} style={{
                      display: 'inline-flex', alignItems: 'center', gap: 3,
                      padding: '1px 5px',
                      background: T.pools[j.pool]?.c || T.line,
                      border: `1px solid ${T.pools[j.pool]?.label || T.ink3}40`,
                      borderRadius: 2,
                      fontFamily: T.mono, fontSize: 9.5,
                      color: T.pools[j.pool]?.label || T.ink2,
                    }}>
                      <StatusDot status={j.status} size={5} pulse={j.status === 'running'}/>
                      {j.handler.replace(/^on_/, '').slice(0, 14)}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </Card>

        {/* Pool health */}
        <Card title="Pool health" subtitle="saturation" noPad>
          {D.pools.map((p, i) => {
            const pct = p.active / p.cap;
            const hot = pct > 0.9;
            return (
              <div key={p.name} className="hifi-row"
                onClick={() => onGo('pools', { focus: p.name })}
                style={{
                  padding: '8px 14px',
                  borderBottom: i < D.pools.length - 1 ? `1px solid ${T.line}` : 'none',
                  cursor: 'pointer',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <PoolChip name={p.name} size="sm"/>
                  <div style={{ flex: 1 }}/>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: hot ? T.status.failed.ink : T.ink2 }}>
                    {p.active}/{p.cap}
                  </span>
                  {p.failed_15m > 0 && (
                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.status.failed.ink }}>
                      {p.failed_15m} failed
                    </span>
                  )}
                </div>
                <CapacityBar pool={p.name}
                  active={p.active} reserved={p.reserved} queued={p.queued} capacity={p.cap}
                  height={8}/>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}

window.OverviewStats = OverviewStats;
