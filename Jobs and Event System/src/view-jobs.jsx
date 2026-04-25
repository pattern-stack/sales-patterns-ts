// Jobs screen — table view + job detail w/ run trace.

const T = window.T;

function JobsScreen({ focusId, onOpenCorr, onOpenEvent }) {
  const D = window.DATA;
  const [selected, setSelected] = React.useState(focusId || D.jobs[0]?.id);
  const [query, setQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState(null);
  const [poolFilter, setPoolFilter] = React.useState(null);

  React.useEffect(() => { if (focusId) setSelected(focusId); }, [focusId]);

  const filtered = D.jobs.filter(j => {
    if (statusFilter && j.status !== statusFilter) return false;
    if (poolFilter && j.pool !== poolFilter) return false;
    if (query && !`${j.id} ${j.handler} ${j.tenant} ${j.scope} ${j.corr_id}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  const sel = D.jobById(selected);

  const statusCounts = {};
  for (const j of D.jobs) statusCounts[j.status] = (statusCounts[j.status] || 0) + 1;

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: `1px solid ${T.line}` }}>
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
            <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>Jobs</div>
            <div style={{ fontFamily: T.mono, fontSize: 11, color: T.ink3 }}>{filtered.length} runs</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <SearchInput value={query} onChange={setQuery} placeholder="handler, id, tenant, correlation…" width={320}/>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>status:</span>
              {['running','waiting','failed','timed_out','completed'].map(s => (
                <StatusBadgeButton key={s} status={s} count={statusCounts[s] || 0}
                  active={statusFilter === s}
                  onClick={() => setStatusFilter(statusFilter === s ? null : s)}/>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>pool:</span>
            {T.poolsOrdered.map(p => (
              <PoolChip key={p} name={p}
                active={poolFilter === p}
                onClick={() => setPoolFilter(poolFilter === p ? null : p)}/>
            ))}
          </div>
        </div>

        <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'auto 68px minmax(140px, 1.3fr) auto minmax(160px, 2fr) 68px 42px',
            padding: '8px 20px',
            borderBottom: `1px solid ${T.line2}`,
            background: T.surface2 + '40',
            fontFamily: T.mono, fontSize: 10, color: T.ink3,
            textTransform: 'uppercase', letterSpacing: 0.6, gap: 12,
            alignItems: 'center',
          }}>
            <div>status</div><div>age</div><div>handler</div><div>pool</div><div>trigger</div><div>dur</div><div>atmpt</div>
          </div>
          {filtered.map(j => {
            const isSel = j.id === selected;
            return (
              <div key={j.id}
                className={`hifi-row ${isSel ? 'active' : ''}`}
                onClick={() => setSelected(j.id)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'auto 68px minmax(140px, 1.3fr) auto minmax(160px, 2fr) 68px 42px',
                  gap: 12, alignItems: 'center',
                  padding: '8px 20px',
                  borderBottom: `1px solid ${T.line}`,
                  cursor: 'pointer',
                  borderLeft: isSel ? `2px solid ${T.accent}` : `2px solid transparent`,
                }}>
                <StatusBadge status={j.status}/>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
                  {fmtAgo(j.enqueued_at, D.now)}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.handler}</span>
                <PoolChip name={j.pool}/>
                <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3, display: 'flex', gap: 4, alignItems: 'center', overflow: 'hidden' }}>
                  {j.trigger.type === 'event' && <><span>event</span><ID muted>{j.trigger.event_id}</ID></>}
                  {j.trigger.type === 'parent_job' && <><span>parent</span><ID muted>{j.trigger.parent_job}</ID></>}
                  {j.trigger.type === 'schedule' && <><span>cron</span><span>{j.trigger.schedule}</span></>}
                  {j.trigger.type === 'manual' && <span>manual</span>}
                </div>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink2 }}>
                  {j.duration_ms != null ? fmtMs(j.duration_ms) : (j.status === 'running' ? '···' : '—')}
                </span>
                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: j.attempt > 1 ? T.status.failed.ink : T.ink3 }}>
                  {j.attempt}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {sel && <JobDetail job={sel} onClose={() => setSelected(null)} onOpenCorr={onOpenCorr} onOpenEvent={onOpenEvent} onOpenJob={setSelected}/>}
    </div>
  );
}

function StatusBadgeButton({ status, count, active, onClick }) {
  const s = T.status[status];
  return (
    <span onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      height: 22, padding: '0 9px',
      background: active ? s.bg : T.surface,
      border: `1px solid ${active ? s.fg + '80' : T.line2}`,
      borderRadius: 999,
      boxShadow: active ? T.chalkInset : 'none',
      fontFamily: T.mono, fontSize: 10.5, lineHeight: 1,
      color: active ? s.ink : T.ink2,
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    }}>
      <StatusDot status={status} size={6}/>
      <span>{status}</span>
      <span style={{ color: active ? s.ink : T.ink3, opacity: 0.7 }}>{count}</span>
    </span>
  );
}

function JobDetail({ job: j, onClose, onOpenCorr, onOpenEvent, onOpenJob }) {
  const D = window.DATA;
  const triggerEvt = j.trigger?.event_id ? D.eventById(j.trigger.event_id) : null;
  const parentJob = j.trigger?.parent_job ? D.jobById(j.trigger.parent_job) : null;
  const emittedEvents = (j.emitted_events || []).map(id => D.eventById(id)).filter(Boolean);
  const childJobs = (j.child_jobs || []).map(id => D.jobById(id)).filter(Boolean);

  // Trace segments for timeline
  const enq = j.enqueued_at ? j.enqueued_at.getTime() : null;
  const st  = j.started_at ? j.started_at.getTime() : null;
  const done = j.completed_at ? j.completed_at.getTime() : null;
  const endT = done || D.now;
  const totalMs = enq && endT ? endT - enq : 1;
  const queueMs = enq && st ? st - enq : 0;
  const runMs   = st ? endT - st : 0;

  return (
    <SideDrawer storageKey="jeview:drawer-job" defaultWidth={520} onClose={onClose}>
      <div className="hifi-scroll" style={{ flex: 1, overflow: 'auto', padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StatusBadge status={j.status} size="md"/>
          <PoolChip name={j.pool} size="md"/>
          <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
            attempt {j.attempt}
          </span>
        </div>
        <div style={{ fontFamily: T.serif, fontSize: 22, fontWeight: 500, color: T.ink, marginTop: 8 }}>
          {j.handler}
        </div>
        <ID muted>{j.id}</ID>

        {/* Correlation callout */}
        <div style={{
          marginTop: 14, padding: 12,
          background: T.surface2 + '60',
          border: `1px solid ${T.line2}`, borderRadius: T.radius,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Hand size={14} color={T.accent3}>correlation</Hand>
            <ID onClick={() => onOpenCorr(j.corr_id)}>{j.corr_id}</ID>
            <div style={{ flex: 1 }}/>
            <span onClick={() => onOpenCorr(j.corr_id)} className="hifi-link" style={{ fontFamily: T.mono, fontSize: 11 }}>
              open trace →
            </span>
          </div>
          <div style={{ marginTop: 6, fontFamily: T.mono, fontSize: 11, color: T.ink2, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {triggerEvt && (
              <div><span style={{ color: T.ink3 }}>triggered by:</span>{' '}
                <ID onClick={() => onOpenEvent(triggerEvt.id)}>{triggerEvt.type}</ID>
              </div>
            )}
            {parentJob && (
              <div><span style={{ color: T.ink3 }}>child of:</span>{' '}
                <ID onClick={() => onOpenJob(parentJob.id)}>{parentJob.handler}</ID>
              </div>
            )}
          </div>
        </div>

        {/* Timeline */}
        <Section title="Timeline">
          <div style={{
            position: 'relative', height: 40, borderRadius: T.radius,
            border: `1px solid ${T.line}`, background: T.surface3,
            overflow: 'hidden',
          }}>
            <div style={{
              position: 'absolute', left: 0, top: 0, bottom: 0,
              width: `${Math.min(100, (queueMs / totalMs) * 100)}%`,
              background: T.status.pending.bg,
              borderRight: queueMs > 0 ? `1px dashed ${T.ink3}` : 'none',
            }}/>
            <div style={{
              position: 'absolute',
              left: `${(queueMs / totalMs) * 100}%`, top: 0, bottom: 0,
              width: `${Math.max(2, (runMs / totalMs) * 100)}%`,
              background: T.status[j.status]?.bg || T.status.running.bg,
            }}/>
            <div style={{
              position: 'absolute', inset: 0, padding: '0 10px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              fontFamily: T.mono, fontSize: 10.5, color: T.ink2,
            }}>
              <span>queued {fmtMs(queueMs)}</span>
              <span>ran {fmtMs(runMs)}{j.status === 'running' ? ' (live)' : ''}</span>
            </div>
          </div>
        </Section>

        {/* Lifecycle trace */}
        <Section title="Lifecycle" count={1 + emittedEvents.length + childJobs.length + (j.completed_at ? 1 : 0)}>
          <TraceTimeline
            items={[
              // Enqueued milestone
              j.enqueued_at && {
                kind: 'milestone', t: j.enqueued_at, indent: 0,
                color: T.ink3,
                title: 'Enqueued',
                subtitle: <>{j.trigger.type}{triggerEvt && <> · <ID muted>{triggerEvt.type}</ID></>}</>,
              },
              // Started milestone
              j.started_at && {
                kind: 'milestone', t: j.started_at, indent: 0,
                color: T.status.running.fg,
                title: 'Started',
                subtitle: <>waited {fmtMs(queueMs)} in pool</>,
              },
              // Emitted events during execution (indent 1)
              ...emittedEvents.map(e => ({
                kind: 'event', t: e.emitted_at, indent: 1,
                pool: e.pool_entered,
                title: e.type,
                subtitle: <>emitted event · <ID muted>{e.id}</ID></>,
                onOpen: () => onOpenEvent(e.id),
                key: 'ee' + e.id,
              })),
              // Child jobs (indent 1, ordered by enqueue time)
              ...childJobs.map(c => ({
                kind: 'job', t: c.enqueued_at, indent: 1,
                status: c.status, pool: c.pool, duration_ms: c.duration_ms,
                title: c.handler,
                subtitle: <>enqueued child · <ID muted>{c.id}</ID></>,
                onOpen: () => onOpenJob(c.id),
                key: 'cj' + c.id,
              })),
              // Completed / failed milestone
              j.completed_at && {
                kind: 'milestone', t: j.completed_at, indent: 0,
                color: j.status === 'failed' || j.status === 'timed_out' ? T.status.failed.fg : T.status.completed.fg,
                title: j.status === 'completed' ? 'Completed' : j.status === 'failed' ? 'Failed' : j.status === 'timed_out' ? 'Timed out' : 'Finished',
                subtitle: <>ran {fmtMs(runMs)}</>,
              },
              // In progress marker
              j.status === 'running' && !j.completed_at && {
                kind: 'note', t: D.now, indent: 0,
                color: T.status.running.fg,
                title: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  In progress <StatusDot status="running" pulse size={6}/>
                </span>,
                subtitle: <>{fmtMs(D.now - (j.started_at?.getTime() || D.now))} so far</>,
              },
            ].filter(Boolean)}
            compact/>
        </Section>

        {/* Error if any */}
        {j.error && (
          <Section title="Error">
            <div style={{
              padding: 10, border: `1px solid ${T.status.failed.fg}66`,
              background: T.status.failed.bg + '60',
              color: T.status.failed.ink,
              fontFamily: T.mono, fontSize: 11, borderRadius: T.radius,
              whiteSpace: 'pre-wrap',
            }}>{j.error}</div>
          </Section>
        )}

        {j.wait_reason && (
          <Section title="Wait reason">
            <div style={{ fontFamily: T.mono, fontSize: 11, color: T.status.waiting.ink }}>
              {j.wait_reason}
            </div>
          </Section>
        )}

        {/* What this job did — shown in Lifecycle trace above */}

        <Section title="Metadata">
          <KV rows={[
            ['job_id', <ID muted>{j.id}</ID>],
            ['handler', j.handler],
            ['pool', <PoolChip name={j.pool}/>],
            ['tenant', j.tenant],
            ['scope', j.scope || '—'],
            ['attempt', j.attempt],
            ['trigger', j.trigger.type],
          ]}/>
        </Section>
      </div>
    </SideDrawer>
  );
}

Object.assign(window, { JobsScreen, JobDetail });
