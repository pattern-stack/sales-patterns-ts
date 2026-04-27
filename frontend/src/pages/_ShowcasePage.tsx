import { useEffect, useState } from "react";
import { T } from "../atoms/tokens";
import { CodeSnippet } from "./_showcase/CodeSnippet";
import { sections } from "./_showcase/sections";

/**
 * Dev-only design vocabulary showcase.
 * Registered at /_showcase only when import.meta.env.DEV === true.
 * Renders every atom variant + a CSS-var debug bar confirming tokens resolve.
 */

interface ResolvedVars {
  rowHeightCozy: string;
  radiusLg: string;
  shadow1: string;
  motionFast: string;
  statusRunning: string;
}

const THEMES = ["chalky-primary", "chalkboard"] as const;
type ThemeName = (typeof THEMES)[number];

function DebugBar() {
  const [vars, setVars] = useState<ResolvedVars | null>(null);
  const [theme, setTheme] = useState<ThemeName>(() => {
    const current = document.documentElement.getAttribute("data-theme");
    return THEMES.includes(current as ThemeName) ? (current as ThemeName) : "chalky-primary";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    const root = document.documentElement;
    const style = getComputedStyle(root);
    setVars({
      rowHeightCozy: style.getPropertyValue("--row-height-cozy").trim(),
      radiusLg:      style.getPropertyValue("--radius-lg").trim(),
      shadow1:       style.getPropertyValue("--shadow-1").trim().slice(0, 40) + "…",
      motionFast:    style.getPropertyValue("--motion-fast").trim(),
      statusRunning: style.getPropertyValue("--status-running").trim(),
    });
  }, [theme]);

  return (
    <div
      style={{
        fontFamily: T.font.mono,
        fontSize: T.fz.micro,
        background: "hsl(var(--muted))",
        borderBottom: "1px solid hsl(var(--border))",
        padding: "var(--space-2) var(--space-4)",
        display: "flex",
        gap: "var(--space-4)",
        flexWrap: "wrap",
        alignItems: "center",
        color: "hsl(var(--muted-foreground))",
      }}
    >
      <strong style={{ color: "hsl(var(--foreground))" }}>CSS token debug</strong>
      <label style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}>
        <span>theme:</span>
        <select
          value={theme}
          onChange={(e) => setTheme(e.target.value as ThemeName)}
          style={{
            fontFamily: T.font.mono,
            fontSize: T.fz.tiny,
            background: "hsl(var(--background))",
            color: "hsl(var(--foreground))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "var(--radius-sm)",
            padding: "2px 6px",
          }}
        >
          {THEMES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </label>
      {vars ? (
        <>
          <span>--row-height-cozy: <strong style={{ color: "hsl(var(--foreground))" }}>{vars.rowHeightCozy || "(not resolved)"}</strong></span>
          <span>--radius-lg: <strong style={{ color: "hsl(var(--foreground))" }}>{vars.radiusLg || "(not resolved)"}</strong></span>
          <span>--motion-fast: <strong style={{ color: "hsl(var(--foreground))" }}>{vars.motionFast || "(not resolved)"}</strong></span>
          <span>--status-running: <strong style={{ color: "hsl(var(--foreground))" }}>{vars.statusRunning || "(not resolved)"}</strong></span>
          <span>--shadow-1: <strong style={{ color: "hsl(var(--foreground))" }}>{vars.shadow1 || "(not resolved)"}</strong></span>
        </>
      ) : (
        <span>resolving…</span>
      )}
    </div>
  );
}

export function ShowcasePage() {
  return (
    <div
      style={{
        background: "hsl(var(--background))",
        minHeight: "100vh",
      }}
    >
      <DebugBar />

      <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "var(--space-8) var(--space-6)" }}>
        <div style={{ marginBottom: "var(--space-8)" }}>
          <h1
            style={{
              fontFamily: T.font.serif,
              fontSize: T.fz.xxl,
              color: "hsl(var(--foreground))",
              margin: 0,
              marginBottom: "var(--space-2)",
            }}
          >
            Design Vocabulary — Phase 1 Showcase
          </h1>
          <p
            style={{
              fontFamily: T.font.sans,
              fontSize: T.fz.base,
              color: "hsl(var(--muted-foreground))",
              margin: 0,
            }}
          >
            All 12 atoms. Every atom references CSS vars only — drop in a new{" "}
            <code style={{ fontFamily: T.font.mono, fontSize: T.fz.small }}>:root[data-theme="..."]</code>{" "}
            block to restyle without touching atom files.
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
          {sections.map((section) => (
            <section key={section.id} id={section.id}>
              <h2
                style={{
                  fontFamily: T.font.serif,
                  fontSize: T.fz.xl,
                  color: "hsl(var(--foreground))",
                  margin: 0,
                  marginBottom: "var(--space-4)",
                  paddingBottom: "var(--space-2)",
                  borderBottom: "1px solid hsl(var(--border))",
                }}
              >
                {section.title}
              </h2>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: section.fullWidth ? "1fr" : "1fr 1fr",
                  gap: "var(--space-4)",
                }}
              >
                <div
                  style={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "var(--radius-md)",
                    padding: "var(--space-4)",
                    boxShadow: "var(--shadow-1)",
                  }}
                >
                  {section.render()}
                </div>
                <CodeSnippet code={section.code} />
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
