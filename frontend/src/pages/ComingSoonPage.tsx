import { DashboardTemplate } from "@pattern-stack/frontend-patterns";

interface ComingSoonPageProps {
  title: string;
  description?: string;
}

/**
 * Placeholder for routes not yet implemented by A1. A2/A3/A4 replace these.
 */
export function ComingSoonPage({ title, description }: ComingSoonPageProps) {
  return (
    <DashboardTemplate
      title={title}
      description={description ?? "Planned for a future iteration"}
    >
      <div
        data-testid="coming-soon-placeholder"
        className="flex flex-col items-center justify-center gap-2 min-h-[400px] rounded-lg border border-dashed border-border bg-muted/30 text-muted-foreground"
      >
        <div className="text-base font-medium text-foreground">
          {title} — coming soon
        </div>
        <div className="text-sm">
          This view is on the roadmap. Track progress in the observability epic.
        </div>
      </div>
    </DashboardTemplate>
  );
}
