---
description: Upload an image and post it as a GitHub issue or PR comment (private-repo safe)
argument-hint: <issue|pr> <number> <image-path> [body...]
allowed-tools: Bash, Read, Glob
---

# /post-image — Post Image to GitHub Issue or PR

Upload a screenshot (or any image) to GitHub via the user-attachments CDN and post it as a comment on the specified issue or PR. Works on **private repos** — the embedded URL respects repo permissions and auto-redirects authed viewers to a 5-min presigned S3 URL. Anonymous fetches return 404.

Delegates to the **gh-attach-image** skill.

## Usage

```
/post-image issue 45 docs/screenshots/01-overview.png Pass 1 audit — overview page
/post-image pr 123 screenshots/before.png Before the fix
/post-image pr 123 screenshots/after.png After the fix
```

## Arguments

- `$1` — `issue` or `pr` (required)
- `$2` — issue/PR number (required)
- `$3` — image path, absolute or relative to repo root (required)
- `$ARGUMENTS` (4+) — optional comment body. If empty, the image is posted with no caption.

## Steps

1. Validate `$1` is `issue` or `pr`; otherwise abort with usage.
2. Validate `$3` exists as a readable file; otherwise abort.
3. Check `$HOME/.config/gh-attach/session.json` exists. If missing, instruct user to run `node scripts/gh-attach-image.mjs --auth` themselves (interactive).
4. Invoke:
   ```
   node scripts/gh-attach-image.mjs --$1 $2 --image $3 --body "{remaining args}"
   ```
5. Report the comment URL printed to stdout.

## Notes

- For multiple images in one comment, invoke `node scripts/gh-attach-image.mjs` directly with multiple `--image` flags and `<!-- gh-attach:IMAGE -->` placeholders in the body. The slash command is the simple one-image path.
- Cross-repo: this command targets the current `gh repo view` repo. For other repos, invoke the script directly with `--repo owner/name`.
