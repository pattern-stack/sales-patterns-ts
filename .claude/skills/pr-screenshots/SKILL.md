---
name: pr-screenshots
description: Post screenshots to GitHub PRs with comments. Auto-invoke when the user says "post screenshot to PR", "add screenshot to PR", "upload image to PR", or wants to attach visual evidence to a pull request. Also exposes /pr-screenshot command.
allowed-tools: Bash, Read, Glob
---

# PR Screenshots

## Purpose

Post screenshots with captions to GitHub PR comments. Uses a headless Playwright script with saved GitHub session cookies — no browser window needed. Useful for visual QA evidence, design verification, and before/after comparisons on PRs.

## Prerequisites

### GitHub Auth

Session cookies must be saved at `.playwright/gh-auth.json`. If missing, prompt the user to run:

```bash
node scripts/playwright-gh-auth.mjs
```

This opens a headed browser for one-time GitHub login. Cookies are saved with 7-day expiry.

### Script

The posting script lives at `scripts/pr-screenshot.mjs`. It:
1. Launches headless Playwright
2. Injects saved GitHub cookies
3. Navigates to the PR
4. Types the comment and uploads the image via GitHub's file chooser
5. Submits the comment

## Instructions

### Posting a Screenshot

Run the script:

```bash
node scripts/pr-screenshot.mjs <pr-number> <image-path> [comment]
```

**Arguments:**
- `pr-number` — The PR number (e.g., `1040`)
- `image-path` — Path to the screenshot file (absolute or relative to repo root)
- `comment` — Optional markdown comment/caption. Supports full GitHub markdown including headers, lists, bold, etc.

**Examples:**

```bash
# With a caption
node scripts/pr-screenshot.mjs 1040 screenshots/search-apex.png "## Visual: Search group counts\n\nCounts update to 2/2/2 when searching Apex."

# Image only, no caption
node scripts/pr-screenshot.mjs 1040 screenshots/search-apex.png

# Multi-line caption
node scripts/pr-screenshot.mjs 1040 screenshots/before.png "## Before/After

**Before:** Group counts showed unfiltered totals
**After:** Counts reflect search results"
```

### Taking Screenshots

Screenshots are typically taken via Chrome DevTools MCP during browser validation:

```
mcp__chrome-devtools__take_screenshot(filePath: "screenshots/my-feature.png")
```

Convention: save to `screenshots/{YYYY-MM-DD}-{short-description}/` with numbered filenames.

### Auth Expired?

If the script fails with "Not authenticated", re-run:

```bash
node scripts/playwright-gh-auth.mjs
```

## Integration with Agents

When delegating to agents that need to post screenshots:

1. The agent takes screenshots during validation (via Chrome DevTools or Playwright MCP)
2. The agent calls the script to post them:
   ```bash
   node scripts/pr-screenshot.mjs <pr#> <path> "<caption>"
   ```

No Playwright MCP session or browser connection needed — the script handles everything headlessly.

## Output

A comment is posted to the specified PR containing:
- The markdown caption (if provided)
- The uploaded screenshot as an embedded image

The script prints `✅ Screenshot posted to <url>` on success.
