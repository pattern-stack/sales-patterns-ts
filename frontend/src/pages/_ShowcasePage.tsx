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

function DebugBar() {
  const [vars, setVars] = useState<ResolvedVars | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const style = getComputedStyle(root);
    setVars({
      rowHeightCozy: style.getPropertyValue("--row-height-cozy").trim(),
      radiusLg:      style.getPropertyValue("--radius-lg").trim(),
      shadow1:       style.getPropertyValue("--shadow-1").trim().slice(0, 40) + "…",
      motionFast:    style.getPropertyValue("--motion-fast").trim(),
      statusRunning: style.getPropertyValue("--status-running").trim(),
    });
  }, []);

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
        color: "hsl(var(--muted-foreground))",
      }}
    >
      <strong style={{ color: "hsl(var(--foreground))" }}>CSS token debug</strong>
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

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-8)" }}>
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
                  gridTemplateColumns: "1fr 1fr",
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
