import { DashboardTemplate } from "@pattern-stack/frontend-patterns";

interface ComingSoonPageProps {
  title: string;
}

/**
 * Placeholder for routes not yet implemented by A1. A2/A3/A4 replace these.
 */
export function ComingSoonPage({ title }: ComingSoonPageProps) {
  return (
    <DashboardTemplate title={title} description="Coming soon">
      <div
        data-testid="coming-soon-placeholder"
        className="flex items-center justify-center min-h-[400px] text-muted-foreground"
      >
        Coming soon.
      </div>
    </DashboardTemplate>
  );
}
