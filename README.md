# Claude Code Wrapped

Your year in Claude Code, Wrapped style. One command totals the tokens you burned from your **local** Claude Code session logs and renders shareable images:

- **Story** 1080×1920 (Instagram / LinkedIn stories)
- **Post** 1080×1080 (LinkedIn / X / Instagram feed)
- 4 styles: `glow` (tokens burned) and `glow-streak` (longest streak) from the original Figma design, plus `terminal` and `receipt`

![Preview of all styles with sample data](docs/preview.jpg)

Nothing is uploaded. The plugin reads `~/.claude/projects/**/*.jsonl` and writes files to a folder on your machine.

## Try it

```bash
# load for one session straight from this folder
claude --plugin-dir ./plugins/tokens-wrapped
```

Then in Claude Code:

```
/tokens-wrapped:wrapped
/tokens-wrapped:wrapped 2026 --styles glow --hide-projects
/tokens-wrapped:wrapped --demo          # preview with sample data
```

Or install from this marketplace:

```
/plugin marketplace add raoufb3n/claude-code-wrapped
/plugin install tokens-wrapped@claude-code-wrapped
```

You can also run the script directly: `node plugins/tokens-wrapped/skills/wrapped/scripts/wrapped.mjs --open`.

## Options

| Flag | What it does |
| --- | --- |
| `2026` or `--year 2026` | Year to wrap (default: current year) |
| `--styles glow,glow-streak` | Pick styles (default: all four) |
| `--formats story,post` | Pick sizes (default: both) |
| `--hide-projects` | Keep project names off the images |
| `--tagline "line one\|line **two**"` | Replace the line under the number on the glow card |
| `--title "My Tokens Burned"` | Glow card title |
| `--handle "@you"` | Footer text |
| `--out DIR` | Output folder (default `./claude-wrapped-<year>`) |
| `--no-png` | Skip PNG export |
| `--open` | Open the gallery when done |
| `--demo` | Use sample data |
| `--json` | Print the stats only |

PNGs are exported with headless Chrome, Edge, Brave or Chromium if one is installed. Otherwise open `index.html` and use the **Download PNG** buttons.

## What's counted

Every assistant response in your transcripts records its usage: input, output, cache writes and cache reads. The headline number is the sum of all four. Cache reads are usually most of it in agentic coding; the receipt card shows the split. Responses split across several log lines are counted once.

## Heads up: keep a full year of history

Claude Code deletes session logs older than `cleanupPeriodDays` (30 days by default). If your Wrapped only covers the last month, add this to `~/.claude/settings.json` so next year's covers everything:

```json
{ "cleanupPeriodDays": 400 }
```

## Requirements

Node.js 18+. No npm dependencies.

## Credits

Fonts: Encode Sans Expanded, Figtree and JetBrains Mono, both under the SIL Open Font License (see `skills/wrapped/assets/fonts`). Not affiliated with Anthropic or Spotify.
