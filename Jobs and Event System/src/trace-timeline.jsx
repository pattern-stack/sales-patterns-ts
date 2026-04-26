// Generic TraceTimeline — reusable vertical timeline with dashed spine,
// glyph nodes, and indented nested rows.
//
// Props:
//   items: [{ kind: 'event'|'job'|'note'|'milestone', t: Date|number, data, indent, label, onOpen }]
//   renderItem: (item) => JSX  (optional — default renderers for known kinds)
//   compact: boolean
//   spineX: px offset of the dashed spine (default 13)
//   showTimeGutter: boolean — show a left time column

const T = window.T;

function TraceTimeline({ items, compact, spineX = 13, showTimeGutter = false, onItemClick }) {
  return (
    <div style={{ position: 'relative' }}>
      {/* Spine */}
      <div style={{
        position: 'absolute',
        left: spineX, top: 6, bottom: 6,
        width: 1, borderLeft: `1px dashed ${T.line2}`,
      }}/>
      {items.map((it, i) => (
        <TraceRow
          key={it.key || i}
          item={it}
          compact={compact}
          spineX={spineX}
          showTimeGutter={showTimeGutter}
          onClick={() => (it.onOpen || onItemClick)?.(it)}/>
      ))}
    </div>
  );
}

function TraceRow({ item, compact, spineX, showTimeGutter, onClick }) {
  const indent = (item.indent || 0) * 22;
  const pad = compact ? '6px 0' : '10px 0';

  return (
    <div onClick={onClick} className={onClick ? 'hifi-row' : ''} style={{
      display: 'flex', gap: 10, alignItems: 'flex-start',
      padding: pad,
      paddingLeft: indent,
      cursor: onClick ? 'pointer' : 'default',
      position: 'relative',
      borderRadius: T.radius,
    }}>
      {/* Indent elbow connector */}
      {indent > 0 && (
        <div style={{
          position: 'absolute',
          left: spineX + 1,
          top: compact ? 13 : 18,
          width: indent - spineX - 2,
          borderTop: `1px dashed ${T.line2}`,
        }}/>
      )}

      {/* Glyph node — fixed column, centered on spine */}
      <div style={{
        width: spineX * 2,
        flexShrink: 0,
        height: compact ? 18 : 22,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        position: 'relative', zIndex: 1,
      }}>
        <TraceNode item={item} compact={compact}/>
      </div>

      {/* Body */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {item.render ? item.render(item) : <DefaultBody item={item} compact={compact}/>}
      </div>

      {/* Time */}
      {item.t != null && (
        <div style={{
          fontFamily: T.mono, fontSize: 10, color: T.ink3,
          flexShrink: 0, paddingTop: 2,
        }}>
          {typeof item.t === 'number' ? fmtTime(new Date(item.t)) : fmtTime(item.t)}
        </div>
      )}
    </div>
  );
}

// Default node glyphs per kind ─────────────────────────────────────
function TraceNode({ item, compact }) {
  const k = item.kind;
  const size = compact ? 14 : 20;

  if (k === 'event') {
    const poolC = T.pools[item.pool]?.c || T.surface3;
    const poolL = T.pools[item.pool]?.label || T.ink3;
    return (
      <div style={{
        width: size, height: size, borderRadius: size/2,
        background: poolC, border: `1.5px solid ${poolL}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: T.mono, fontSize: compact ? 9 : 11, fontWeight: 600, color: poolL,
      }}>◆</div>
    );
  }
  if (k === 'job') {
    const s = T.status[item.status] || T.status.pending;
    return (
      <div style={{
        width: size - 4, height: size - 4, borderRadius: 3,
        background: s.bg, border: `1px solid ${s.fg}`,
        marginTop: 2,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <StatusDot status={item.status} size={compact ? 4 : 6} pulse={item.status === 'running'}/>
      </div>
    );
  }
  if (k === 'milestone') {
    return (
      <div style={{
        width: 9, height: 9, borderRadius: 0, transform: 'rotate(45deg)',
        background: item.color || T.ink,
      }}/>
    );
  }
  if (k === 'note') {
    return (
      <div style={{
        width: 10, height: 10, borderRadius: 5,
        border: `1.5px dashed ${item.color || T.accent}`,
        background: 'transparent',
      }}/>
    );
  }
  // default
  return <div style={{ width: 8, height: 8, borderRadius: 4, background: T.ink3 }}/>;
}

// Default body renderers per kind ─────────────────────────────────
function DefaultBody({ item, compact }) {
  if (item.kind === 'event') {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 1 }}>
          <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, textTransform: 'uppercase' }}>event</span>
          <PoolChip name={item.pool} size="sm"/>
          {item.source && <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>· {item.source}</span>}
        </div>
        <div style={{ fontFamily: T.sans, fontSize: compact ? 12 : 13, fontWeight: 500, color: T.ink }}>
          {item.title || item.label}
        </div>
        {item.subtitle && (
          <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>
            {item.subtitle}
          </div>
        )}
      </>
    );
  }
  if (item.kind === 'job') {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, textTransform: 'uppercase' }}>job</span>
          <StatusBadge status={item.status}/>
          {item.pool && <PoolChip name={item.pool} size="sm"/>}
          {item.duration_ms != null && (
            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3 }}>
              {fmtMs(item.duration_ms)}
            </span>
          )}
        </div>
        <div style={{ fontFamily: T.mono, fontSize: compact ? 11 : 12, color: T.ink, marginTop: 2 }}>
          {item.title || item.label}
        </div>
        {item.subtitle && (
          <div style={{ fontFamily: T.mono, fontSize: 10.5, color: item.error ? T.status.failed.ink : T.ink3 }}>
            {item.subtitle}
          </div>
        )}
      </>
    );
  }
  if (item.kind === 'milestone' || item.kind === 'note') {
    return (
      <>
        <div style={{ fontFamily: T.sans, fontSize: compact ? 11.5 : 12.5, color: T.ink, fontWeight: 500 }}>
          {item.title || item.label}
        </div>
        {item.subtitle && (
          <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink3 }}>{item.subtitle}</div>
        )}
      </>
    );
  }
  return <span>{item.label}</span>;
}

window.TraceTimeline = TraceTimeline;
