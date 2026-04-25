// Events screen — list + detail drawer.

const T = window.T;

function EventsScreen({ focusId, onGo, onOpenCorr, onOpenJob }) {
  const D = window.DATA;
  const [selected, setSelected] = React.useState(focusId || D.events[0]?.id);
  const [query, setQuery] = React.useState('');
  const [poolFilter, setPoolFilter] = React.useState(null);

  React.useEffect(() => { if (focusId) setSelected(focusId); }, [focusId]);

  const filtered = D.events.filter(e => {
    if (poolFilter && e.pool_entered !== poolFilter) return false;
    if (query && !`${e.id} ${e.type} ${e.tenant} ${e.scope} ${e.corr_id}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });
  const sel = D.eventById(selected);

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      {/* Left list */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: `1px solid ${T.line}` }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
            <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Events</div>
            <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
              {filtered.length} · last 60s
            </div>
            <div style={{ flex: 1 }}/>
            <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.accent2, display: 'flex', alignItems: 'center', gap: 4 }}>
              <StatusDot status="running" pulse size={6}/> live
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <SearchInput value={query} onChange={setQuery} placeholder="id, type, tenant, scope, correlation…" width={320}/>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3, marginRight: 2 }}>pool:</span>
              {T.poolsOrdered.filter(p => p.startsWith('events_')).map(p => (
                <PoolChip key={p} name={p}
                  active={poolFilter === p}
                  onClick={() => setPoolFilter(poolFilter === p ? null : p)}/>
              ))}
            </div>
          </div>
        </div>

        {/* Ticker-style list */}
        <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          {filtered.map(e => {
            const isSel = e.id === selected;
            return (
              <div key={e.id}
                className={`hifi-row ${isSel ? 'active' : ''}`}
                onClick={() => setSelected(e.id)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '76px 120px 200px 1fr auto auto',
                  gap: 12, alignItems: 'center',
                  padding: '10px 20px',
                  borderBottom: `1px solid ${T.line}`,
                  cursor: 'pointer',
                  borderLeft: isSel ? `2px solid ${T.accent}` : `2px solid transparent`,
                }}>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                  {fmtAgo(e.emitted_at, D.now)}
                </span>
                <PoolChip name={e.pool_entered}/>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <ID>{e.type}</ID>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>{e.tenant}/{e.scope}</span>
                  {e.parent_event && (
                    <span style={{ fontFamily: T.hand, fontSize: 13, color: T.accent3 }}>
                      ← from {e.parent_event.slice(-4)}
                    </span>
                  )}
                </div>
                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
                  {e.source === 'inbound' ? '↓ inbound' : '↑ emitted'}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink2 }}>
                  {(e.jobs_enqueued || []).length} jobs
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right drawer */}
      {sel && <EventDetail event={sel} onClose={() => setSelected(null)} onOpenCorr={onOpenCorr} onOpenJob={onOpenJob}/>}
    </div>
  );
}

function EventDetail({ event: e, onClose, onOpenCorr, onOpenJob }) {
  const D = window.DATA;
  const parent = e.parent_event ? D.eventById(e.parent_event) : null;
  const parentJob = e.parent_job ? D.jobById(e.parent_job) : null;
  const enqueuedJobs = (e.jobs_enqueued || []).map(id => D.jobById(id)).filter(Boolean);
  const deliveries = e.deliveries || D.deliveries.filter(d => d.event_id === e.id);

  return (
    <SideDrawer storageKey="jeview:drawer-event" defaultWidth={480} onClose={onClose}>
      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: 20 }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <PoolChip name={e.pool_entered} size="md"/>
          <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
            {e.source === 'inbound' ? '↓ inbound' : '↑ emitted'}
          </span>
        </div>
        <div style={{ fontFamily: T.serif, fontSize: 22, fontWeight: 500, color: T.ink, marginTop: 6, marginBottom: 2 }}>
          {e.type}
        </div>
        <ID muted>{e.id}</ID>

        {/* Correlation callout */}
        <div style={{
          marginTop: 14,
          padding: 12,
          background: T.surface2 + '60',
          border: `1px solid ${T.line2}`,
          borderRadius: T.radius,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Hand size={14} color={T.accent3}>correlation</Hand>
            <ID onClick={() => onOpenCorr(e.corr_id)}>{e.corr_id}</ID>
            <div style={{ flex: 1 }}/>
            <span onClick={() => onOpenCorr(e.corr_id)} className="hifi-link" style={{ fontFamily: T.mono, fontSize: 11 }}>
              open trace →
            </span>
          </div>
          {/* Upstream */}
          {(parent || parentJob) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: T.mono, fontSize: 11, color: T.ink2 }}>
              <span style={{ color: T.ink3 }}>emitted by:</span>
              {parentJob && <ID onClick={() => onOpenJob(parentJob.id)}>{parentJob.handler}</ID>}
              {parent && <ID onClick={() => {}}>(from {parent.type})</ID>}
            </div>
          )}
          {!parent && !parentJob && e.source === 'inbound' && (
            <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>
              inbound from external source
            </div>
          )}
        </div>

        {/* Trace — upstream → this event → enqueued jobs */}
        <Section title="Trace" count={(parent ? 1 : 0) + (parentJob ? 1 : 0) + 1 + enqueuedJobs.length}>
          <TraceTimeline
            items={[
              // Upstream parent event
              parent && {
                kind: 'event', t: parent.emitted_at, indent: 0,
                pool: parent.pool_entered, source: parent.source,
                title: parent.type,
                subtitle: <>upstream event · <ID muted>{parent.id}</ID></>,
                onOpen: () => {/* could route to parent event */},
                key: 'up-e',
              },
              // Upstream parent job
              parentJob && {
                kind: 'job', t: parentJob.started_at || parentJob.enqueued_at, indent: parent ? 1 : 0,
                status: parentJob.status, pool: parentJob.pool, duration_ms: parentJob.duration_ms,
                title: parentJob.handler,
                subtitle: <>emitted this event · <ID muted>{parentJob.id}</ID></>,
                onOpen: () => onOpenJob(parentJob.id),
                key: 'up-j',
              },
              // This event (highlighted via bigger milestone)
              {
                kind: 'event', t: e.emitted_at, indent: 0,
                pool: e.pool_entered, source: e.source,
                title: <span style={{ fontWeight: 600 }}>{e.type} <span style={{ fontFamily: T.sans, fontWeight: 400, fontSize: 10.5, color: T.accent3, marginLeft: 4 }}>— this event</span></span>,
                subtitle: <>{e.tenant}/{e.scope} · <ID muted>{e.id}</ID></>,
                key: 'this',
              },
              // Jobs enqueued (indent 1)
              ...enqueuedJobs.map(j => ({
                kind: 'job', t: j.enqueued_at, indent: 1,
                status: j.status, pool: j.pool, duration_ms: j.duration_ms,
                title: j.handler,
                subtitle: <ID muted>{j.id}</ID>,
                onOpen: () => onOpenJob(j.id),
                key: 'ej' + j.id,
              })),
              // Handlers with no jobs (matched but suppressed / skipped)
              ...((e.handlers_triggered || [])
                .filter(h => !enqueuedJobs.some(j => j.handler === h))
                .map(h => {
                  const hd = D.handlerByName(h);
                  return {
                    kind: 'note', t: e.emitted_at, indent: 1,
                    color: T.ink3,
                    title: <span style={{ fontFamily: T.mono, fontSize: 11 }}>{h}</span>,
                    subtitle: <>handler matched · <span style={{ color: T.ink3 }}>no job enqueued</span>{hd && <> · <PoolChip name={hd.pool} size="sm"/></>}</>,
                    key: 'h' + h,
                  };
                })),
              enqueuedJobs.length === 0 && (e.handlers_triggered || []).length === 0 && {
                kind: 'note', t: e.emitted_at, indent: 1,
                color: T.ink4,
                title: <span style={{ color: T.ink3, fontStyle: 'italic' }}>no handlers matched</span>,
                key: 'none',
              },
            ].filter(Boolean)}
            compact/>
        </Section>

        {/* Outbound deliveries, if any */}
        {deliveries.length > 0 && (
          <Section title="Bridge deliveries" count={deliveries.length}>
            {deliveries.map(d => (
              <div key={d.id || d.endpoint} style={{
                padding: '8px 10px', border: `1px solid ${T.line}`, borderRadius: T.radius,
                marginBottom: 6,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StatusBadge status={d.status}/>
                  <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>
                    {d.endpoint}
                  </span>
                  <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
                    {fmtMs(d.latency_ms)}
                  </span>
                </div>
                {d.error && (
                  <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.status.failed.ink, marginTop: 4 }}>
                    attempt {d.attempt} · {d.error}
                  </div>
                )}
              </div>
            ))}
          </Section>
        )}

        {/* Body */}
        <Section title="Event body">
          <pre style={{
            fontFamily: T.mono, fontSize: 10.5, color: T.ink,
            background: T.surface3, border: `1px solid ${T.line}`, borderRadius: T.radius,
            padding: 10, margin: 0,
            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          }}>{JSON.stringify(e.body || {}, null, 2)}</pre>
        </Section>

        {/* Metadata */}
        <Section title="Metadata">
          <KV rows={[
            ['event_id', <ID muted>{e.id}</ID>],
            ['type', e.type],
            ['tenant', e.tenant],
            ['scope', e.scope || '—'],
            ['pool_entered', <PoolChip name={e.pool_entered}/>],
            ['emitted_at', fmtTime(e.emitted_at)],
            ['source', e.source],
          ]}/>
        </Section>
      </div>
    </SideDrawer>
  );
}

function Section({ title, count, children }) {
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{
        display: 'flex', alignItems: 'baseline', gap: 6,
        fontFamily: T.sans, fontSize: 11.5, fontWeight: 600, color: T.ink2,
        textTransform: 'uppercase', letterSpacing: 0.6,
        marginBottom: 8,
      }}>
        <span>{title}</span>
        {count != null && <span style={{ fontFamily: T.mono, color: T.ink3, fontWeight: 400 }}>{count}</span>}
      </div>
      {children}
    </div>
  );
}

function EmptyLine({ children }) {
  return <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3, fontStyle: 'italic' }}>{children}</div>;
}

function JobRowMini({ job: j, onClick, showCorr }) {
  return (
    <div className="hifi-row" onClick={onClick} style={{
      padding: '8px 10px',
      border: `1px solid ${T.line}`, borderRadius: T.radius,
      marginBottom: 6,
      display: 'grid',
      gridTemplateColumns: 'auto 1fr auto auto',
      gap: 8, alignItems: 'center', cursor: 'pointer',
    }}>
      <StatusBadge status={j.status}/>
      <div style={{ minWidth: 0, overflow: 'hidden' }}>
        <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.handler}</div>
        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
          <ID muted>{j.id}</ID>{showCorr && <> · <ID muted>{j.corr_id}</ID></>}
        </div>
      </div>
      <PoolChip name={j.pool} size="sm"/>
      <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
        {j.duration_ms != null ? fmtMs(j.duration_ms) : (j.status === 'running' ? '···' : '—')}
      </span>
    </div>
  );
}

Object.assign(window, { EventsScreen, JobRowMini, Section, EmptyLine });
