---
name: team
description: Spin up an agent team with split-panel teammates for parallel work. Use when the user says "team", "swarm", "teammates", or wants multiple agents working in parallel on review, implementation, research, or debugging tasks.
allowed-tools: Agent, TeamCreate, TeamDelete, TaskCreate, TaskList, TaskGet, TaskUpdate, SendMessage, Read, Glob, Grep, Bash(git:*)
user-invocable: true
---

# Agent Team Skill

Spin up a coordinated team of Claude Code agents working in split-panel tmux panes.

## Prerequisites

Agent teams require two settings in `~/.claude/settings.json`:

```json
{
  "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" },
  "teammateMode": "tmux"
}
```

## Composable Agents

All agents live in `.claude/agents/` and work both solo and as team members:

| Agent | Job | Default Model | Override for Teams |
|-------|-----|---------------|-------------------|
| `understander` | Explore + prove understanding | sonnet | opus |
| `planner` | Break into PR-sized issues | sonnet | opus |
| `specifier` | Create implementation specs | sonnet | opus |
| `implementer` | Write code following specs | sonnet | opus |
| `validator` | Run gates, review (read-only) | sonnet | opus |
| `coordinator` | Orchestrate multi-issue work | — | opus |
| `browser-pilot` | Visual verification | sonnet | — |

When spawning agents as teammates, override model to `opus` for more autonomous execution. When running as sequential subagents, use the default `sonnet` for speed/cost.

## How It Works

1. **TeamCreate** creates a named team + shared task list
2. **TaskCreate** populates the task list with work items
3. **Agent** with `team_name` spawns teammates into split panes
4. Teammates self-coordinate via the shared task list and messaging
5. **SendMessage** for inter-agent communication
6. **TeamDelete** cleans up when done

## Instructions

### 1. Parse the user's request

Determine the team structure from the user's prompt:

| Pattern | Teammates | Example |
|---------|-----------|---------|
| `/team review` | validator (x2-3, parallel) | Review current branch changes |
| `/team build <spec>` | implementer + validator | Implement from a spec file |
| `/team investigate <issue>` | 2-3 understanders | Debug with competing theories |
| `/team research <topic>` | 2-3 understanders | Parallel exploration |

### 2. Create the team

```
TeamCreate({ team_name: "<descriptive-name>" })
```

### 3. Create tasks

Create one task per teammate with clear, self-contained descriptions. Each task should have enough context for the teammate to work independently.

### 4. Spawn teammates

Spawn all teammates in a single message for true parallelism:

```
Agent({
  name: "reviewer-1",
  team_name: "<team-name>",
  model: "opus",
  run_in_background: true,
  prompt: "You are on the <team-name> team. <specific context and instructions>"
})
```

### 5. Monitor and synthesize

- Teammate messages arrive automatically — no polling needed
- Use `SendMessage` to redirect teammates or give follow-up instructions
- Synthesize findings as teammates report back

### 6. Shutdown and cleanup

When all work is done:
1. Send shutdown requests to all teammates
2. Wait for confirmations
3. `TeamDelete()`

## Team Presets

### `/team review` — Review current branch
Spawns 2-3 validators in parallel, each reviewing a subset of changed files.

### `/team build <spec-file>` — Implement from spec
Spawns implementer + validator. Implementer writes code, validator reviews.

### `/team investigate` — Debug with hypotheses
Spawns 2-3 understanders exploring different theories. They message each other to challenge findings.

### `/team research <topic>` — Parallel exploration
Spawns 2-3 understanders exploring different aspects simultaneously.

## Best Practices

- **3-5 teammates max** — more adds coordination overhead with diminishing returns
- **Independent work** — avoid assigning two teammates to the same files
- **Rich prompts** — teammates don't inherit the lead's conversation history
- **Model override** — use `opus` for autonomous team work, `sonnet` for quick sequential subagents
- **Require plan approval** for risky changes — spawn with `mode: "plan"`

## Token Cost Warning

Agent teams use ~7x the tokens of a single session. Best for tasks where parallel exploration genuinely adds value.
