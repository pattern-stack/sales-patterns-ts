// Design tokens — "Chalky Primary" palette.
// Cool paper, blue/pink/lavender pastels, cocoa-free. No browns, oranges, greens.

window.T = {
  // Surfaces — cool off-white paper, not warm cream
  bg:           '#f4f6fb',   // app background (cool paper)
  surface:      '#fbfcff',   // cards, drawers (cool white)
  surface2:     '#eaeefa',   // subtle fill (headers, chips)
  surface3:     '#f0f3fb',   // table zebra
  surfaceChalk: '#e4ebfa',   // chalky pastel fill (selected states)
  inkLine:      '#2a2a3d',
  line:         '#d9dff0',
  line2:        '#c4cce5',

  // Ink — cool slate, never true black
  ink:          '#2a2a3d',   // primary text (deep slate)
  ink2:         '#5a5c75',   // secondary
  ink3:         '#8b8ea5',   // tertiary / meta
  ink4:         '#b8bcce',   // disabled / very faint

  // Accent — PRIMARY leaning: blueberry, pink, lavender
  accent:       '#5864d6',   // blueberry — primary action ink
  accent2:      '#5864d6',   // alias: "live/positive" now uses blueberry (no greens)
  accent3:      '#8b6bd9',   // lavender — links/secondary
  accentMagenta:'#d4559a',   // magenta — alerts, secondary highlights
  accentYellow: '#c9a023',   // honey — warm highlight, annotations, "waiting"
  // Accent PASTEL fills (for chips, active states)
  accentBg:     '#d7ddfa',   // soft blueberry wash
  accent2Bg:    '#f5d4e6',   // soft magenta wash
  accent3Bg:    '#e0d6f5',   // soft lavender wash
  accentYellowBg:'#f5e6a8',  // soft butter wash

  // Status — remapped to cool primary palette
  // pending=neutral slate, running=blueberry, waiting=pink,
  // completed=teal-leaning-blue, failed=rose, timed_out=hatched rose, canceled=dove
  status: {
    pending:   { bg: '#e5e7f0', fg: '#6a6d83', ink: '#3f4258' },
    running:   { bg: '#cbd4f7', fg: '#3b4fb8', ink: '#1f2a7a' },
    waiting:   { bg: '#f5e6a8', fg: '#8a6a14', ink: '#5e4708' }, // butter yellow
    completed: { bg: '#c9d8f7', fg: '#3a5fb5', ink: '#1e3780' }, // blue-leaning "done"
    failed:    { bg: '#f0c0d0', fg: '#a8326a', ink: '#6e1142' },
    timed_out: { bg: '#f0c0d0', fg: '#a8326a', ink: '#6e1142' },
    canceled:  { bg: '#d8dae6', fg: '#6d7088', ink: '#3b3e55' },
  },

  // Pools — keep variety but recolor into cool/primary hue set.
  // inbound=periwinkle, change=lilac, outbound=rose, interactive=sky,
  // batch=lavender, onboarding=pink, billing=indigo
  pools: {
    events_inbound:  { c: '#c4cff5', label: '#2d3d9b', reserved: true,  icon: '→' },
    events_change:   { c: '#d4c6f2', label: '#4a2d9b', reserved: true,  icon: '↻' },
    events_outbound: { c: '#f2c6dc', label: '#9b2d6b', reserved: true,  icon: '←' },
    interactive:     { c: '#bfd8f5', label: '#2d6baa', reserved: false, icon: '◎' },
    batch:           { c: '#dcd2f5', label: '#5a3db0', reserved: false, icon: '▤' },
    onboarding:      { c: '#f5c6e0', label: '#a8357a', reserved: false, icon: '✦' },
    billing:         { c: '#c2cef5', label: '#2a3fa8', reserved: false, icon: '$' },
  },
  poolsOrdered: [
    'events_inbound', 'events_change', 'events_outbound',
    'interactive', 'batch', 'onboarding', 'billing',
  ],

  // Typography
  mono: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`,
  sans: `'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif`,
  serif: `'Newsreader', 'Iowan Old Style', Georgia, serif`,
  hand: `'Caveat', cursive`,

  // Geometry — chunky, friendly
  radius: 6,
  radiusLg: 12,
  radiusPill: 999,
  rowHeight: 32,

  // Shadows (cool, chalky paper with blue tint)
  shadow1: '0 1px 0 rgba(42,42,61,0.04), 0 2px 4px rgba(42,42,61,0.05)',
  shadow2: '0 4px 14px rgba(42,42,61,0.08), 0 1px 2px rgba(42,42,61,0.05)',
  shadow3: '0 14px 36px rgba(42,42,61,0.14), 0 2px 4px rgba(42,42,61,0.06)',
  chalkInset: 'inset 0 -1px 0 rgba(42,42,61,0.08), inset 0 1px 0 rgba(255,255,255,0.6)',
};
