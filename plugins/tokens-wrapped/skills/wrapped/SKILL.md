---
name: wrapped
description: Build a Spotify Wrapped-style year in review of the user's Claude Code token usage, with shareable story and post images.
argument-hint: "[year] [--styles glow,glow-streak,model-twin,top-artist] [--formats story,post] [--hide-projects] [--tagline \"line one|line **two**\"] [--handle @you] [--demo]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/wrapped.mjs" *)
---

Create the user's Claude Code Wrapped.

1. Run this command (it only reads local session logs under ~/.claude/projects and writes images to a new folder; nothing is uploaded):

   `node "${CLAUDE_SKILL_DIR}/scripts/wrapped.mjs" $ARGUMENTS`

   If `node` is not installed, tell the user the plugin needs Node.js 18 or later and stop.

2. The command prints JSON. If it has an `error` (no usage found for that year), tell the user, and suggest `--demo` to preview the designs with sample data.

3. Otherwise reply with a short, fun recap:
   - The headline: total tokens burned (`summary.totalCompact`), then sessions, active days, longest streak, busiest day, peak hour, main model and top project.
   - Where the files are: the `gallery` HTML (every card with a Download PNG button) and the PNG paths, if any. If `pngNote` is set, say PNGs can be downloaded from the gallery.
   - Offer to open the gallery (`open` on macOS, `xdg-open` on Linux, `start` on Windows).

4. Coverage: if `summary.coverage.partial` is true, explain that Claude Code deletes session logs after `cleanupPeriodDays` days (30 by default), so the numbers only cover `coverage.from` to `coverage.to`. Offer to set `"cleanupPeriodDays": 400` in `~/.claude/settings.json` so next year's Wrapped covers the whole year. Only change that file if the user says yes, and keep their other settings.

5. Note that the total includes cache reads, which are most of the tokens in agentic coding; give the split from `summary.totals`.

6. Offer to draft a short LinkedIn or X caption for the post. Do not claim percentiles or rankings against other users: the plugin has no data about anyone else.

Styles, all in the Spotify Wrapped 2026 look: `glow` (My Tokens Burned, lime), `glow-streak` (My Longest Streak, violet), `model-twin` (My Model Twin: main model, peak hour, streak, top project, favourite day), `top-artist` (My Top Artist trading card with tokens and sessions). Use `--hide-projects` if the user does not want project names on the images. `--tagline` replaces the line under the number on the glow card (use `|` for a line break and `**bold**`).
