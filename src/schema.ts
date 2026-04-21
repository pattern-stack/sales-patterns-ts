/**
 * Drizzle schema root.
 * Re-exports the generated schema barrel. Codegen owns src/generated/schema.ts
 * — add or remove entity YAML to change the table set.
 *
 * Subsystem tables (domain_events etc.) are re-exported below so drizzle-kit
 * + Atlas pick them up when diffing. Do NOT inline subsystem schemas here —
 * they're owned by the subsystem package and updated via
 * `pts codegen subsystem install <name>`.
 */
export * from './generated/schema';
export * from './shared/subsystems/events/domain-events.schema';
export {
  jobs,
  jobRuns,
  jobSteps,
  jobRunStatusEnum,
  jobStepKindEnum,
  jobStepStatusEnum,
  collisionModeEnum,
  replayFromEnum,
  parentClosePolicyEnum,
  waitKindEnum,
  triggerSourceEnum,
} from './shared/subsystems/jobs/job-orchestration.schema';
