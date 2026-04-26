// OverviewScreen — wrapper with toggle between Gantt and Stats variants.

const T = window.T;

function OverviewScreen(props) {
  const [variant, setVariant] = React.useState(() => localStorage.getItem('jeview:overview') || 'gantt');
  const onChange = (v) => {
    setVariant(v);
    localStorage.setItem('jeview:overview', v);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Header with variant toggle */}
      <div style={{
        padding: '14px 20px',
        borderBottom: `1px solid ${T.line}`,
        display: 'flex', alignItems: 'baseline', gap: 12,
        background: T.surface,
      }}>
        <div style={{ fontFamily: T.serif, fontSize: 24, fontWeight: 500, color: T.ink }}>
          Overview
        </div>
        <div style={{ fontFamily: T.sans, fontSize: 12, color: T.ink3 }}>
          all tenants · <span style={{ color: T.accent2 }}>● live</span>
        </div>
        <div style={{ flex: 1 }}/>
        <Hand size={13} color={T.ink3} style={{ fontStyle: 'italic' }}>
          layout:
        </Hand>
        <Segmented
          options={[
            { value: 'gantt', label: 'Timeline + pools' },
            { value: 'stats', label: 'Stats + chains' },
          ]}
          value={variant}
          onChange={onChange}/>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        {variant === 'gantt' ? <OverviewGantt {...props}/> : <OverviewStats {...props}/>}
      </div>
    </div>
  );
}

window.OverviewScreen = OverviewScreen;
