import { Chip } from "./Chip";
import { StatusDot } from "./StatusDot";
import { T } from "./tokens";
import type { StatusVariant } from "./tokens";

export type { StatusVariant } from "./tokens";

export interface StatusBadgeProps {
  status: StatusVariant;
  size?: "sm" | "md" | "lg";
  withDot?: boolean;
  label?: string;
  className?: string;
}

const STATUS_LABELS: Record<StatusVariant, string> = {
  pending:   "Pending",
  running:   "Running",
  waiting:   "Waiting",
  completed: "Completed",
  failed:    "Failed",
  timed_out: "Timed Out",
  canceled:  "Canceled",
};

export function StatusBadge({
  status,
  size = "sm",
  withDot = false,
  label,
  className,
}: StatusBadgeProps) {
  const vars = T.statusVar[status];
  const bgColor = `hsl(var(${vars.bg}))`;
  const inkColor = `hsl(var(${vars.ink}))`;
  const displayLabel = label ?? STATUS_LABELS[status];

  return (
    <Chip
      bgColor={bgColor}
      inkColor={inkColor}
      size={size}
      hatched={status === "timed_out"}
      className={className}
    >
      {withDot && (
        <StatusDot
          status={status}
          size="sm"
          pulse={status === "running"}
        />
      )}
      <span>{displayLabel}</span>
    </Chip>
  );
}
