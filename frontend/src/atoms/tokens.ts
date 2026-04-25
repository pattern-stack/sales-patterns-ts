/**
 * Typed wrapper over CSS custom properties.
 * All values are references — CSS vars remain the source of truth.
 * Import T in atoms; never import raw hex or px strings elsewhere.
 */
export const T = {
  fz: {
    micro: "10.5px", // mono meta: timestamps, counts
    tiny:  "11px",   // mono IDs, tags
    small: "12px",   // body small
    base:  "13px",   // body default
    md:    "14px",   // UI labels
    lg:    "16px",   // section titles (sans)
    xl:    "20px",   // page subtitle (sans-medium)
    xxl:   "24px",   // page title (serif)
    hero:  "32px",   // overview big numbers (serif)
  },
  font: {
    sans:  "var(--font-sans)",
    serif: "var(--font-serif)",
    mono:  "var(--font-mono)",
    hand:  "var(--font-hand)",
  },
  density: {
    rowH:    "var(--row-height-cozy)",
    rowPadX: "var(--row-pad-x)",
    rowPadY: "var(--row-pad-y)",
  },
  radius: {
    sm:   "var(--radius-sm)",
    md:   "var(--radius-md)",
    lg:   "var(--radius-lg)",
    pill: "var(--radius-pill)",
  },
  shadow: {
    s1:    "var(--shadow-1)",
    s2:    "var(--shadow-2)",
    s3:    "var(--shadow-3)",
    chalk: "var(--chalk-inset)",
  },
  motion: {
    fast: "var(--motion-fast)",
    mid:  "var(--motion-mid)",
    slow: "var(--motion-slow)",
    ease: "var(--ease-out)",
  },
  // state name → CSS var name for bg/ink/border derivation
  statusVar: {
    pending:   { bg: "--status-pending-bg",   ink: "--status-pending-ink",   dot: "--status-pending"   },
    running:   { bg: "--status-running-bg",   ink: "--status-running-ink",   dot: "--status-running"   },
    waiting:   { bg: "--status-waiting-bg",   ink: "--status-waiting-ink",   dot: "--status-waiting"   },
    completed: { bg: "--status-completed-bg", ink: "--status-completed-ink", dot: "--status-completed" },
    failed:    { bg: "--status-failed-bg",    ink: "--status-failed-ink",    dot: "--status-failed"    },
    timed_out: { bg: "--status-timed_out-bg", ink: "--status-timed_out-ink", dot: "--status-timed_out" },
    canceled:  { bg: "--status-canceled-bg",  ink: "--status-canceled-ink",  dot: "--status-canceled"  },
  } satisfies Record<string, { bg: string; ink: string; dot: string }>,
} as const;

export type StatusVariant = keyof typeof T.statusVar;
