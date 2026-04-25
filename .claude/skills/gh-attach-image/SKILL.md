---
name: gh-attach-image
description: Upload images to GitHub issue/PR comments via the user-attachments CDN, working on PRIVATE repos. Use when an agent needs to embed screenshots in an issue or PR comment — markdown links to `/blob/.../?raw=true` and `raw.githubusercontent.com` both 404 in private-repo comment rendering. Trigger words: "post screenshot", "attach image to issue", "embed image in PR comment", "upload image to GitHub".
allowed-tools: Bash
---

# gh-attach-image

## Purpose

Embed images in GitHub issue/PR comments on private repos. Native `gh issue comment` doesn't upload images — it only takes markdown — and markdown image URLs pointing at private-repo blob paths fail to render. This skill drives GitHub's native React composer via headless Playwright to perform a real upload, then posts the comment with the resulting `user-attachments/assets/<uuid>` URL inlined.

## Privacy semantics

The asset URL embedded in the comment is auth-gated: anonymous fetch returns 404; an authed user with repo access gets a 302 to a 5-minute presigned S3 URL. The 5-minute window is AWS's standard presigned-URL behavior — it's leakable by an authed viewer but expires automatically. For typical screenshots (no PII / secrets) this is fine; for sensitive content treat the same as you would any private GitHub attachment.

## Prerequisites

- `playwright` installed at repo root (`bun add -d playwright && bunx playwright install chromium`).
- `gh` CLI authenticated (`gh auth status`).
- One-time GitHub session capture (cookies stored at `~/.config/gh-attach/session.json`):
  ```
  node scripts/gh-attach-image.mjs --auth
  ```
  Opens a headed browser. Log in, then close it. Refresh every few weeks when the session expires.

## Instructions

1. Confirm session exists: `test -f "$HOME/.config/gh-attach/session.json"`. If missing, instruct the user to run `node scripts/gh-attach-image.mjs --auth` themselves (it needs an interactive headed browser).
2. Build the comment body. Use `<!-- gh-attach:IMAGE -->` placeholders to control image placement; one placeholder per `--image`, in order. If no placeholders are present, images are appended.
3. Invoke the script with `--issue N` or `--pr N` (one is required — the script needs a real composer to drive). Pass `--image path` repeatedly for multiple images. Pass `--body "..."` for the comment text.
4. The script prints the comment URL to stdout on success.

## Output

On success: a single line — the GitHub URL of the posted comment.

On failure: an error to stderr. Common modes:
- `No session at ...` → run `--auth`
- `Upload timed out for X` → file too large, browser hung, or session expired (re-run `--auth`)
- `gh: ...` → `gh` CLI auth issue

## Examples

### Single image with caption
```bash
node scripts/gh-attach-image.mjs --issue 45 \
  --image docs/screenshots/before.png \
  --body "## Pass 1 audit

Overview route at 1440×900 — pool legend pills are too faded."
```
Image appended to body.

### Multiple images, controlled placement

Two placeholder forms are supported. **Pick one form per body — do NOT invent your own placeholder syntax.**

**Form 1 (preferred): `<!-- gh-attach:IMAGE -->` HTML comment.** Substituted in order — the Nth comment gets the Nth `--image`. Resilient: if substitution fails, the comment is invisible (no broken text in the rendered comment).

```bash
node scripts/gh-attach-image.mjs --pr 123 \
  --image before.png --image after.png \
  --body "## Diff

**Before:** <!-- gh-attach:IMAGE -->

**After:** <!-- gh-attach:IMAGE -->"
```

**Form 2: numbered `PLACEHOLDER_N` inside a markdown image src.** Useful inside tables or anywhere you want explicit positional control beyond ordering. N is 1-indexed and matches the 1-based `--image` position. The script substitutes `![alt](PLACEHOLDER_N)` → `![alt](<asset-url>)`.

```bash
node scripts/gh-attach-image.mjs --issue 47 \
  --image chalky.png --image chalkboard.png \
  --body "| Chalky | Chalkboard |
|---|---|
| ![chalky-overview](PLACEHOLDER_1) | ![chalkboard-overview](PLACEHOLDER_2) |"
```

**Hard rules to avoid the broken-image trap:**
- Do NOT mix the two forms in the same body.
- Do NOT use `PLACEHOLDER_NN` outside an image src — it must be inside `![alt](...)`. The script only substitutes that form.
- Do NOT invent variants like `IMG_NN`, `{{image}}`, etc. The script does not recognize them and the body will ship with literal placeholder text.
- If the script detects any unresolved `PLACEHOLDER_NN` after substitution, it errors out — fix your `--image` count or your placeholder indices.

### Upload only (no comment)
```bash
node scripts/gh-attach-image.mjs --upload-only --issue 45 \
  --image screenshot.png
# stdout: https://github.com/user-attachments/assets/<uuid>
```
Useful when composing the comment via `gh issue comment` directly.

### Cross-repo target
```bash
node scripts/gh-attach-image.mjs --repo pattern-stack/codegen-patterns --issue 99 \
  --image screenshot.png --body "..."
```
Defaults to the current `gh repo view` repo if `--repo` is omitted.
