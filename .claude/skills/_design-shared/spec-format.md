# Design-loop spec contract — v1

This is the canonical spec format consumed by `/design-loop` (authoring + implementing) and `/design-audit` (grading). Both skills inline this file at invocation time, so any spec must match this contract or the loop will refuse it.

## Version

`spec_format: 1`

The auditor and implementer read the version. If a spec declares a different version, refuse with: *"Spec format version mismatch: spec is vN, package is v1. Upgrade the spec or pin the package."*

## Required structure

A design-loop spec is a markdown file with these blocks, in this order:

```markdown
# {Surface name} — design spec

spec_format: 1

## Locked decisions
{Each decision is a numbered item. Each is a one-sentence assertion + a one-sentence justification. No "TBD", no "we should consider". If it's not locked, it's not in this block.}

1. Density: 36px cozy rows. Justification: matches Linear/Notion baseline; tested in Phase 0 mockups.
2. Caveat handwritten font: kept, scoped to ≤2 use sites. Justification: …
…

## Phases
{Each phase ships in one PR. List in order. Each phase has its own block below.}

- [ ] Phase 1 — {name}
- [ ] Phase 2 — {name}
…

## Phase 1 — {name}

### Deliverables
{Concrete artifacts. File-level. Atom contracts go here.}

#### Tokens
{CSS custom properties added to theme files. List with name + type + scope.}

#### Atoms
{For each new atom: name, file path, TS interface, 3-line behavior note. No more, no less.}

```ts
// frontend/src/atoms/Chip.tsx
interface ChipProps { ... }
```

#### Showcase route
A `/_showcase` route is required. Lists every new atom in its variants. Dev-only (`import.meta.env.DEV`). Used by the auditor for screenshot capture.

### Acceptance criteria
{Falsifiable. Each AC is gradable by typecheck, lint, runtime check, or visual diff.}

- [ ] `tsc --noEmit` exits 0
- [ ] Biome lint exits 0; no `biome-ignore` added
- [ ] `/_showcase` loads with 0 console errors under each declared theme
- [ ] All N atoms render in showcase
- [ ] **Theme-swap falsification**: every declared theme renders the surface with no visual regressions or contrast failures. Auditor produces side-by-side screenshots.
- [ ] **WCAG AA contrast**: all text meets 4.5:1 against its background under every theme. Auditor measures.
- [ ] No theme-specific code in atoms — atoms reference CSS variables only, no hardcoded colors/fonts.

### Themes declared
{List every theme the auditor must verify. Minimum 1. If only 1 declared, the theme-swap AC is waived but the auditor MUST note this in its report.}

- chalky-primary (default)
- chalkboard
```

## Authoring rules

1. **Locked decisions are locked.** If a decision needs revisiting, that's a new spec, not an edit. The auditor grades against locked decisions verbatim.
2. **Atom contracts include TS interfaces.** A name + description is not enough. The implementer should be able to write the file from the contract alone.
3. **Acceptance criteria are falsifiable.** "Looks good" is not an AC. "0 console errors", "4.5:1 contrast", "atom file contains no hex/rgb literals" are.
4. **One PR per phase.** If a phase is too big for one PR, split it. Phase boundaries are also user-gate boundaries.
5. **No phase-jumping.** The implementer must not anticipate Phase N+1 decisions while building Phase N. Rejected at audit.

## Auditor rules (what the spec promises the auditor)

- Every AC is gradable from outside the implementer's head — typecheck output, route HTTP status, console logs, screenshot diffs, contrast measurements.
- Every claim in `## Locked decisions` is checkable against the built artifact.
- The showcase route is the single source of truth for visual review. The auditor does not navigate to feature pages unless the spec explicitly directs it.

## Implementer rules (what the spec promises the implementer)

- The contract is complete: tokens listed, atoms specified with TS, showcase entries enumerated. The implementer does not invent atoms not listed.
- Theme-swap AC means atoms must use CSS variables only. No hex/rgb/font-family literals in atom files. The one exception (data-density numerics like `11.5px` in mono grids) must be flagged in the implementer report.
- Findings from a prior audit round are addressed in a single fix commit, not spread across the next phase's work.

## Out of scope for v1

- Animation / motion specs beyond keyframe declarations in tokens.
- Cross-browser matrices. Auditor runs in Chromium only.
- Accessibility beyond WCAG AA contrast. Keyboard nav, ARIA, etc. are organism-level concerns.
- Performance budgets.

These are documented as non-goals so the auditor doesn't surface them as findings.
