#!/usr/bin/env node
// npx entry point: same as the plugin's script, but prints a readable summary
// and opens the gallery. Usage: npx github:raoufb3n/claude-code-wrapped [options]
const [major] = process.versions.node.split(".").map(Number);
if (major < 18) {
  console.error(`Claude Code Wrapped needs Node.js 18 or later (you have ${process.versions.node}).`);
  process.exit(1);
}
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`Claude Code Wrapped: your year in Claude Code as Spotify Wrapped-style cards.

Reads your local Claude Code logs (~/.claude/projects). Nothing is uploaded.

Usage: npx github:raoufb3n/claude-code-wrapped [year] [options]

  --styles glow,glow-streak,model-twin,top-artist   pick cards (default: all)
  --formats story,post     story 1080x1920, post 1080x1080 (default: both)
  --hide-projects          keep project names off the images
  --handle "@you"          footer text
  --tagline "a|**b**"      line under the number on the glow card
  --out DIR                output folder (default ./claude-wrapped-<year>)
  --no-png                 skip PNG export (needs Chrome, Edge or Chromium)
  --no-open                don't open the gallery
  --demo                   sample data
  --json                   print the stats as JSON only`);
  process.exit(0);
}
process.argv.push("--pretty");
if (!args.includes("--no-open") && !args.includes("--json")) process.argv.push("--open");
await import("../plugins/tokens-wrapped/skills/wrapped/scripts/wrapped.mjs");
