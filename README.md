# Claude Code Wrapped

Your year in Claude Code as **Spotify Wrapped–style** images. One command totals the tokens you burned from your **local** Claude Code session logs and drafts shareable cards in the look of Spotify Wrapped 2026:

- **Story** 1080×1920 (Instagram / LinkedIn stories)
- **Post** 1080×1080 (LinkedIn / X / Instagram feed)

| Style | Card |
| --- | --- |
| `glow` | **My Tokens Burned**: your total, lime glow |
| `glow-streak` | **My Longest Streak**: days in a row, violet glow |
| `model-twin` | **My Model Twin**: main model, peak hour, streak, top project, favourite day |
| `top-artist` | **My Top Artist**: Claude as your #1 artist, with tokens and sessions on the trading card |

![Preview of all styles with sample data](docs/preview.jpg)

Nothing is uploaded. The plugin reads `~/.claude/projects/**/*.jsonl` and writes files to a folder on your machine.

## Quick start: one command, no install

Have Node.js 18+ and some Claude Code history on this computer? Run:

```bash
npx github:raoufb3n/claude-code-wrapped
```

It reads your local Claude Code logs, prints your numbers, saves the cards to `./claude-wrapped-<year>` and opens the gallery. Add `--demo` for sample data or `--help` for every option.

## Use it inside Claude Code

With the plugin, Claude also writes a recap of your year and can draft a caption for your post.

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

From a clone you can also run `node bin/cli.mjs`.

## Options

| Flag | What it does |
| --- | --- |
| `2026` or `--year 2026` | Year to wrap (default: current year) |
| `--styles glow,model-twin` | Pick styles (default: all four) |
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

Every assistant response in your transcripts records its usage: input, output, cache writes and cache reads. The headline number is the sum of all four. Cache reads are usually most of it in agentic coding; the JSON output and `stats.json` show the split. Responses split across several log lines are counted once.

## Heads up: keep a full year of history

Claude Code deletes session logs older than `cleanupPeriodDays` (30 days by default). If your Wrapped only covers the last month, add this to `~/.claude/settings.json` so next year's covers everything:

```json
{ "cleanupPeriodDays": 400 }
```

## Requirements

Node.js 18+. No npm dependencies. PNG export uses Chrome, Edge, Brave or Chromium if installed.

## Credits

Designs adapted from the *Spotify Wrapped 2026 – 33 Editable Designs* Figma Community file. Fonts: Encode Sans Expanded and Figtree, under the SIL Open Font License (see `skills/wrapped/assets/fonts`).

Not affiliated with, endorsed by or sponsored by Spotify or Anthropic. "Spotify" and "Wrapped" belong to Spotify; the cards use no Spotify logo.
