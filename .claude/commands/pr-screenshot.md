---
description: Post a screenshot with a comment to a GitHub PR
argument-hint: <pr-number> <image-path> [comment...]
allowed-tools: Bash, Read, Glob
---

# /pr-screenshot — Post Screenshot to PR

Post a screenshot with an optional caption to a GitHub pull request comment.

## Usage

```
/pr-screenshot 1040 screenshots/search-apex.png Counts update during search
/pr-screenshot 1040 screenshots/before.png ## Before/After\n\nShowing the change
/pr-screenshot 1040 screenshots/feature.png
```

**Arguments:**
- `$1`: PR number
- `$2`: Image path (relative to repo root or absolute)
- Remaining: Optional comment/caption (markdown supported)

## Steps

### 1. Validate

Check that `.playwright/gh-auth.json` exists. If not:

```
GitHub auth not saved. Run this first:
  ! node scripts/playwright-gh-auth.mjs
```

Check that the image file exists at the given path. If not, list available screenshots:

```bash
ls screenshots/
```

### 2. Post

Run the script:

```bash
node scripts/pr-screenshot.mjs $ARGUMENTS
```

### 3. Confirm

Report the result. On success, link to the PR.

## Error Handling

- **Auth expired**: Tell the user to re-run `node scripts/playwright-gh-auth.mjs`
- **Image not found**: List available screenshots and suggest the closest match
- **Script timeout**: GitHub may be slow — suggest retrying
