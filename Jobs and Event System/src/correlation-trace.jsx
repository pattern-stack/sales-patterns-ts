// Correlation trace — now uses the generic <TraceTimeline/>.

const T = window.T;

function CorrelationTrace({ corrId, onClose, onOpenEvent, onOpenJob }) {
  const D = window.DATA;
  const events = D.eventsByCorr(corrId);
  const jobs = D.jobsByCorr(corrId);

  // Build items: events at indent=0, jobs they enqueue at indent=1
  const items = [];
  for (const e of events) {
    items.push({
      kind: 'event', t: e.emitted_at, indent: 0,
      pool: e.pool_entered, source: e.source,
      title: e.type,
      subtitle: <>{e.tenant}/{e.scope} · <ID muted>{e.id}</ID>{(e.jobs_enqueued || []).length > 0 && <> · triggered {e.jobs_enqueued.length} job(s)</>}</>,
      onOpen: () => onOpenEvent(e.id),
      key: 'e' + e.id,
    });
    // Jobs enqueued by this event, nested
    for (const jid of (e.jobs_enqueued || [])) {
      const j = D.jobById(jid);
      if (j) items.push({
        kind: 'job', t: j.enqueued_at, indent: 1,
        status: j.status, pool: j.pool, duration_ms: j.duration_ms,
        title: j.handler,
        subtitle: <><ID muted>{j.id}</ID>{j.error && <span style={{ color: T.status.failed.ink }}> · {j.error}</span>}</>,
        error: !!j.error,
        onOpen: () => onOpenJob(j.id),
        key: 'j' + j.id,
      });
    }
  }

  // Catch jobs not tied to an event (shouldn't happen but just in case)
  const refJobs = new Set(items.filter(x => x.kind === 'job').map(x => x.key.slice(1)));
  for (const j of jobs) {
    if (!refJobs.has(j.id)) {
      items.push({
        kind: 'job', t: j.enqueued_at, indent: 0,
        status: j.status, pool: j.pool, duration_ms: j.duration_ms,
        title: j.handler,
        subtitle: <ID muted>{j.id}</ID>,
        onOpen: () => onOpenJob(j.id),
        key: 'j' + j.id,
      });
    }
  }

  items.sort((a, b) => {
    const ta = typeof a.t === 'number' ? a.t : a.t.getTime();
    const tb = typeof b.t === 'number' ? b.t : b.t.getTime();
    return ta - tb;
  });

  const completed = jobs.filter(j => j.status === 'completed').length;
  const running = jobs.filter(j => j.status === 'running').length;
  const failed = jobs.filter(j => j.status === 'failed' || j.status === 'timed_out').length;

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(42,37,31,0.25)', backdropFilter: 'blur(2px)',
      zIndex: 50,
      display: 'flex', justifyContent: 'flex-end',
    }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        width: 640, height: '100%',
        background: T.surface,
        boxShadow: T.shadow3,
        display: 'flex', flexDirection: 'column',
        animation: 'slideInDrawer 0.22s ease-out',
      }}>
        <div style={{
          padding: '16px 20px', borderBottom: `1px solid ${T.line}`,
          background: T.surface2 + '60',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Hand size={16} color={T.accent3}>correlation trace</Hand>
            <ID>{corrId}</ID>
            <div style={{ flex: 1 }}/>
            <button onClick={onClose} style={{
              appearance: 'none', background: 'transparent', border: 'none', color: T.ink3,
              cursor: 'pointer', fontSize: 20, lineHeight: 1,
            }}>×</button>
          </div>
          <div style={{ marginTop: 8, display: 'flex', gap: 14, fontFamily: T.mono, fontSize: 11, color: T.ink2 }}>
            <span>{events.length} events</span>
            <span>{jobs.length} jobs</span>
            <span style={{ color: T.accent2 }}>{completed} done</span>
            {running > 0 && <span style={{ color: T.status.running.ink }}>{running} running</span>}
            {failed > 0 && <span style={{ color: T.status.failed.ink }}>{failed} failed</span>}
          </div>
        </div>

        <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          <TraceTimeline items={items}/>
        </div>
      </div>
    </div>
  );
}

window.CorrelationTrace = CorrelationTrace;
