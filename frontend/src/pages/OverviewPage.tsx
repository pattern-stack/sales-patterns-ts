import { DashboardTemplate } from "@pattern-stack/frontend-patterns";

/**
 * Overview landing page — A1 ships the empty shell. A4 will fill in
 * stats + gantt inside the template body.
 */
export function OverviewPage() {
  return (
    <DashboardTemplate
      title="Overview"
      description="Jobs & events at a glance"
    >
      <div data-testid="overview-placeholder" />
    </DashboardTemplate>
  );
}
