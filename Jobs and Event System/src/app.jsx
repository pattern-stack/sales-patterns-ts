// Top-level app shell: left nav, topbar with correlation search, view router.

const T = window.T;

const NAV = [
  { id: 'overview', label: 'Overview',  icon: '◐' },
  { id: 'events',   label: 'Events',    icon: '◆' },
  { id: 'jobs',     label: 'Jobs',      icon: '▦' },
  { id: 'pools',    label: 'Pools',     icon: '▤' },
  { id: 'bridge',   label: 'Bridge',    icon: '↗' },
];

function App() {
  const [view, setView] = React.useState(() => {
    return localStorage.getItem('jeview:view') || 'overview';
  });
  const [payload, setPayload] = React.useState(null);
  const [corrOpen, setCorrOpen] = React.useState(null);
  const [search, setSearch] = React.useState('');
  const [navOpen, setNavOpen] = React.useState(() => {
    const v = localStorage.getItem('jeview:navOpen');
    return v === null ? true : v === '1';
  });
  const [navWidth, setNavWidth] = React.useState(() => {
    const v = parseInt(localStorage.getItem('jeview:navWidth') || '', 10);
    return Number.isFinite(v) && v >= 140 && v <= 360 ? v : 180;
  });
  const [dragging, setDragging] = React.useState(false);

  const go = (v, p) => {
    setView(v);
    setPayload(p || null);
    localStorage.setItem('jeview:view', v);
  };

  const openCorr = (cid) => setCorrOpen(cid);
  const openEvent = (id) => go('events', { focus: id });
  const openJob = (id) => go('jobs', { focus: id });

  const toggleNav = () => {
    const next = !navOpen;
    setNavOpen(next);
    localStorage.setItem('jeview:navOpen', next ? '1' : '0');
  };

  // Drag-to-resize nav ─────────────────────────────────────
  React.useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      const w = Math.min(360, Math.max(140, e.clientX));
      setNavWidth(w);
    };
    const onUp = () => {
      setDragging(false);
      setNavWidth(w => { localStorage.setItem('jeview:navWidth', String(w)); return w; });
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

  const onSearchSubmit = () => {
    if (!search.trim()) return;
    const q = search.trim();
    if (q.startsWith('cor_')) { openCorr(q); return; }
    if (q.startsWith('evt_')) { openEvent(q); return; }
    if (q.startsWith('run_')) { openJob(q); return; }
    // default: try as correlation
    openCorr(q);
  };

  return (
    <div style={{
      width: '100vw', height: '100vh',
      display: 'flex', flexDirection: 'column',
      background: T.bg, color: T.ink,
      fontFamily: T.sans,
    }}>
      {/* Top bar */}
      <div style={{
        height: 48, flexShrink: 0,
        display: 'flex', alignItems: 'center', gap: 14,
        padding: '0 18px',
        borderBottom: `1px solid ${T.line}`,
        background: T.surface,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 26, height: 26, borderRadius: 8,
            background: T.accentBg, color: T.accent,
            border: `1px solid ${T.accent}66`,
            boxShadow: T.chalkInset,
            fontFamily: T.serif, fontSize: 14, fontWeight: 600,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>◆</div>
          <div style={{ fontFamily: T.serif, fontSize: 16, fontWeight: 500, fontStyle: 'italic', letterSpacing: -0.1 }}>pattern-stack</div>
          <span style={{ color: T.ink4, fontSize: 12 }}>/</span>
          <div style={{ fontFamily: T.sans, fontSize: 13, color: T.ink2 }}>jobs & events</div>
        </div>
        <div style={{ flex: 1 }}/>
        {/* Global correlation search */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          height: 32, padding: '0 12px',
          background: T.surface, border: `1px solid ${T.line2}`, borderRadius: 999,
          boxShadow: T.chalkInset,
          width: 360,
        }}>
          <span style={{ color: T.ink3, fontSize: 13 }}>⌕</span>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && onSearchSubmit()}
            placeholder="find by correlation / event / job id…"
            style={{
              flex: 1, appearance: 'none', border: 'none', outline: 'none',
              background: 'transparent', fontFamily: T.mono, fontSize: 11.5, color: T.ink,
              minWidth: 0,
            }}
          />
          <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, border: `1px solid ${T.line2}`, padding: '1px 6px', borderRadius: 4 }}>↵</span>
        </div>
        <Btn size="sm" icon="◷" variant="ghost">last 1h</Btn>
        <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.accent2, display: 'flex', alignItems: 'center', gap: 5 }}>
          <StatusDot status="running" pulse size={7}/> live
        </span>
      </div>

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Left nav */}
        <div style={{
          width: navOpen ? navWidth : 44, flexShrink: 0,
          borderRight: `1px solid ${T.line}`,
          background: T.surface,
          padding: navOpen ? '14px 8px' : '14px 4px',
          display: 'flex', flexDirection: 'column', gap: 2,
          position: 'relative',
          transition: dragging ? 'none' : 'width 0.18s ease, padding 0.18s ease',
        }}>
          {/* Collapse toggle */}
          <div onClick={toggleNav} style={{
            display: 'flex', alignItems: 'center', justifyContent: navOpen ? 'flex-end' : 'center',
            padding: navOpen ? '2px 6px 6px' : '2px 0 8px',
            cursor: 'pointer',
            color: T.ink3,
            fontFamily: T.mono, fontSize: 14,
          }} title={navOpen ? 'Collapse sidebar' : 'Expand sidebar'}>
            <span style={{
              width: 20, height: 20, borderRadius: 3,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              transition: 'transform 0.18s ease',
              transform: navOpen ? 'rotate(0)' : 'rotate(180deg)',
            }}>⟨</span>
          </div>

          {NAV.map(n => {
            const isActive = view === n.id;
            return (
              <div key={n.id} onClick={() => go(n.id)}
                title={!navOpen ? n.label : undefined}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: navOpen ? '8px 12px' : '8px 0',
                  justifyContent: navOpen ? 'flex-start' : 'center',
                  borderRadius: 999,
                  cursor: 'pointer',
                  background: isActive ? T.accentBg : 'transparent',
                  color: isActive ? T.ink : T.ink2,
                  border: `1px solid ${isActive ? T.accent + '55' : 'transparent'}`,
                  boxShadow: isActive ? T.chalkInset : 'none',
                  fontFamily: T.sans, fontSize: 13, fontWeight: isActive ? 600 : 500,
                }}>
                <span style={{ fontFamily: T.mono, fontSize: 14, width: 16, textAlign: 'center', color: isActive ? T.accent : T.ink3 }}>{n.icon}</span>
                {navOpen && <span>{n.label}</span>}
              </div>
            );
          })}
          <div style={{ flex: 1 }}/>
          {/* Pool legend — only when open */}
          {navOpen && (
            <div style={{ padding: 8, borderTop: `1px dashed ${T.line2}`, marginTop: 8 }}>
              <div style={{ fontFamily: T.mono, fontSize: 9.5, color: T.ink3, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>
                pools
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {T.poolsOrdered.map(p => (
                  <div key={p} onClick={() => go('pools', { focus: p })} style={{ cursor: 'pointer' }}>
                    <PoolChip name={p} size="sm"/>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resize handle — only when open */}
          {navOpen && (
            <div
              onMouseDown={() => setDragging(true)}
              style={{
                position: 'absolute',
                top: 0, bottom: 0, right: -3,
                width: 6,
                cursor: 'col-resize',
                zIndex: 2,
                background: dragging ? T.accent + '40' : 'transparent',
                transition: 'background 0.12s ease',
              }}
              onMouseEnter={(e) => { if (!dragging) e.currentTarget.style.background = T.accent + '22'; }}
              onMouseLeave={(e) => { if (!dragging) e.currentTarget.style.background = 'transparent'; }}
            />
          )}
        </div>

        {/* Main */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          {view === 'overview'  && <OverviewScreen  onOpenCorr={openCorr} onGo={go}/>}
          {view === 'events'    && <EventsScreen    focusId={payload?.focus} onGo={go} onOpenCorr={openCorr} onOpenJob={openJob}/>}
          {view === 'jobs'      && <JobsScreen      focusId={payload?.focus} onOpenCorr={openCorr} onOpenEvent={openEvent}/>}
          {view === 'pools'     && <PoolsScreen     focusName={payload?.focus} onGo={go}/>}
          {view === 'bridge'    && <BridgeScreen    onOpenEvent={openEvent}/>}
        </div>
      </div>

      {corrOpen && (
        <CorrelationTrace
          corrId={corrOpen}
          onClose={() => setCorrOpen(null)}
          onOpenEvent={(id) => { setCorrOpen(null); openEvent(id); }}
          onOpenJob={(id) => { setCorrOpen(null); openJob(id); }}
        />
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App/>);
