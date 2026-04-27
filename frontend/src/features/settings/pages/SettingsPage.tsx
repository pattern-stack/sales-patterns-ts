/**
 * `/settings` — settings index page.
 *
 * Tile-list of settings sections; each tile navigates to a sub-page. Today
 * the only section is "Connections" (`/settings/integrations`). Future
 * additions (Preferences, Notifications, API keys, Team, Billing) drop into
 * `SECTIONS` below as new entries — no component edits.
 */

import { useNavigate } from "react-router-dom";
import { DashboardTemplate } from "@pattern-stack/frontend-patterns";
import { Plug } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card } from "../../../atoms/Card";
import { T } from "../../../atoms/tokens";

interface SettingsSection {
  key: string;
  title: string;
  description: string;
  icon: LucideIcon;
  path: string;
  /** When set, renders a small label after the title (e.g. "2 connected"). */
  meta?: string;
}

const SECTIONS: SettingsSection[] = [
  {
    key: "connections",
    title: "Connections",
    description:
      "OAuth integrations with CRM, email, calendar, and meeting tools.",
    icon: Plug,
    path: "/settings/integrations",
  },
];

export function SettingsPage() {
  const navigate = useNavigate();

  return (
    <DashboardTemplate
      title="Settings"
      description="Workspace and account configuration."
    >
      <div
        data-testid="settings-page"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-3)",
        }}
      >
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <button
              key={section.key}
              type="button"
              onClick={() => navigate(section.path)}
              data-testid={`settings-section-${section.key}`}
              style={{
                all: "unset",
                cursor: "pointer",
                display: "block",
                width: "100%",
              }}
            >
              <Card pad="var(--space-4)">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "var(--space-3)",
                  }}
                >
                  <Icon
                    size={20}
                    aria-hidden
                    style={{
                      color: "hsl(var(--muted-foreground))",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: "var(--space-2)",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: T.font.sans,
                          fontSize: T.fz.base,
                          fontWeight: 600,
                          color: "hsl(var(--foreground))",
                        }}
                      >
                        {section.title}
                      </span>
                      {section.meta && (
                        <span
                          style={{
                            fontFamily: T.font.mono,
                            fontSize: T.fz.micro,
                            color: "hsl(var(--muted-foreground))",
                          }}
                        >
                          {section.meta}
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontFamily: T.font.sans,
                        fontSize: T.fz.small,
                        color: "hsl(var(--muted-foreground))",
                        lineHeight: T.lh.snug,
                      }}
                    >
                      {section.description}
                    </span>
                  </div>
                  <span
                    aria-hidden
                    style={{
                      fontFamily: T.font.mono,
                      fontSize: T.fz.base,
                      color: "hsl(var(--muted-foreground))",
                      flexShrink: 0,
                    }}
                  >
                    →
                  </span>
                </div>
              </Card>
            </button>
          );
        })}
      </div>
    </DashboardTemplate>
  );
}
