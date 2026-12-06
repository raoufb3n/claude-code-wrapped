#!/usr/bin/env node
// Claude Code Wrapped: totals your Claude Code token usage for a year and renders
// Spotify Wrapped-style story (1080x1920) and post (1080x1080) cards.
// Usage: node wrapped.mjs [--year 2026] [--out DIR] [--styles glow,glow-streak,model-twin,top-artist]
//        [--formats story,post] [--hide-projects] [--tagline "line one|line **two**"]
//        [--title "My Tokens Burned"] [--handle "@you"] [--no-png] [--open] [--demo] [--json]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { collect, demoStats } from "./stats.mjs";
import { renderCard, STYLES, FORMATS, compact } from "./cards.mjs";

function parseArgs(argv) {
  const o = { year: new Date().getFullYear(), styles: STYLES, formats: Object.keys(FORMATS), png: true };
  // Claude may pass all arguments as one string; split that shell-style.
  // Arguments the shell already split are kept whole, so paths and handles can contain spaces.
  let toks = argv;
  if (argv.length === 1 && /\s/.test(argv[0])) {
    toks = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g; let m;
    while ((m = re.exec(argv[0]))) toks.push(m[1] ?? m[2] ?? m[3]);
  }
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], next = () => toks[++i];
    if (/^\d{4}$/.test(a)) o.year = Number(a);
    else if (a === "--year") o.year = Number(next());
    else if (a === "--out") o.out = next();
    else if (a === "--styles" || a === "--style") o.styles = next().split(",").filter((x) => STYLES.includes(x));
    else if (a === "--formats" || a === "--format") o.formats = next().split(",").filter((x) => x in FORMATS);
    else if (a === "--hide-projects") o.hideProjects = true;
    else if (a === "--tagline") o.tagline = next();
    else if (a === "--title") o.title = next();
    else if (a === "--handle") o.handle = next();
    else if (a === "--no-png") o.png = false;
    else if (a === "--open") o.open = true;
    else if (a === "--demo") o.demo = true;
    else if (a === "--json") o.json = true;
    else if (a === "--pretty") o.pretty = true;
  }
  if (!o.styles.length) o.styles = STYLES;
  if (!o.formats.length) o.formats = Object.keys(FORMATS);
  return o;
}

function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  for (const p of c) if (fs.existsSync(p)) return p;
  for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
    try { return execFileSync("which", [bin], { encoding: "utf8" }).trim(); } catch { /* not found */ }
  }
  return null;
}

function toPng(chrome, svgFile, pngFile, W, H) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "wrapped-chrome-"));
  try {
    execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
      `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "--force-device-scale-factor=1",
      `--screenshot=${pngFile}`, "file://" + svgFile], { stdio: "ignore", timeout: 60000 });
    return fs.existsSync(pngFile);
  } catch { return false; } finally { fs.rmSync(profile, { recursive: true, force: true }); }
}

function gallery(stats, cards) {
  const cov = stats.coverage;
  const note = stats.demo ? "Sample data, not your real usage."
    : cov.partial
      ? `Your logs only go back to ${cov.from}. Claude Code deletes transcripts after ${cov.cleanupPeriodDays ?? 30} days by default, so raise <code>cleanupPeriodDays</code> in ~/.claude/settings.json to keep next year's full history.`
      : `Covers ${cov.from} to ${cov.to}.`;
  const items = cards.map((c) => `
    <figure class="${c.format}">
      <img src="data:image/svg+xml;base64,${Buffer.from(c.svg).toString("base64")}" width="${c.W}" height="${c.H}" alt="${c.style} ${c.format}">
      <figcaption><span>${c.style} · ${c.format}</span>
        <button onclick="png(this, ${c.W}, ${c.H}, '${c.name}.png')">Download PNG</button></figcaption>
    </figure>`).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Claude Code Wrapped ${stats.year}</title>
<style>
  body{margin:0;background:#0f0f0e;color:#ecebe6;font:16px/1.5 system-ui,sans-serif}
  header{max-width:1100px;margin:0 auto;padding:40px 24px 8px}
  h1{margin:0 0 4px;font-size:32px} .note{color:#a9a89f;margin:0}
  .stats{display:flex;flex-wrap:wrap;gap:24px;margin:16px 0 0;color:#cdf564;font-weight:600}
  main{max-width:1100px;margin:0 auto;padding:24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:28px}
  figure{margin:0} img{width:100%;height:auto;border-radius:14px;display:block;box-shadow:0 8px 30px #0008}
  figcaption{display:flex;justify-content:space-between;align-items:center;margin-top:10px;color:#a9a89f;text-transform:capitalize}
  button{background:#cdf564;color:#141414;border:0;border-radius:99px;padding:7px 14px;font-weight:700;cursor:pointer}
</style></head><body>
<header><h1>Your ${stats.year} Claude Code Wrapped</h1><p class="note">${note}</p>
<div class="stats"><span>${compact(stats.totals.total)} tokens</span><span>${stats.sessions} sessions</span><span>${stats.activeDays} active days</span><span>${stats.longestStreak}-day streak</span></div></header>
<main>${items}</main>
<script>
async function png(btn, w, h, name){
  const img = btn.closest('figure').querySelector('img');
  const i = new Image(); i.src = img.src; await i.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(i, 0, 0, w, h);
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); }, 'image/png');
}
</script></body></html>`;
}

// Human-readable summary for the npx command.
function pretty(s, out, html, cards, chrome, wantPng) {
  const n = (x) => Math.round(x).toLocaleString("en-US");
  const hour = s.peakHour == null ? "–" : `${s.peakHour % 12 || 12} ${s.peakHour < 12 ? "AM" : "PM"}`;
  const L = [
    "",
    `  Claude Code Wrapped ${s.year}${s.demo ? "  (sample data)" : ""}`,
    "",
    `  Tokens burned   ${compact(s.totals.total)}  (${n(s.totals.total)})`,
    `  Sessions        ${n(s.sessions)} over ${s.activeDays} active days`,
    `  Longest streak  ${s.longestStreak} days`,
    s.busiestDay ? `  Busiest day     ${s.busiestDay.date}  (${compact(s.busiestDay.tokens)} tokens)` : null,
    `  Peak hour       ${hour}`,
    s.models[0] ? `  Main model      ${s.models[0].name}` : null,
    s.topProjects[0] ? `  Top project     ${s.topProjects[0].name}` : null,
    "",
    `  Cache reads are ${Math.round((100 * s.totals.cacheRead) / Math.max(1, s.totals.total))}% of the total.`,
  ];
  if (s.coverage?.partial) L.push(`  Only covers ${s.coverage.from} to ${s.coverage.to}: Claude Code deletes logs after cleanupPeriodDays`,
    `  (30 by default). Set "cleanupPeriodDays": 400 in ~/.claude/settings.json to keep a full year.`);
  L.push("", `  ${cards.length} cards in ${out}`, `  Gallery: ${html}`);
  if (wantPng && !chrome) L.push("  No Chrome/Edge found for PNGs: open the gallery and use the Download PNG buttons.");
  return L.filter((x) => x !== null).join("\n") + "\n";
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const stats = o.demo ? demoStats(o.year) : await collect({ year: o.year });
  if (o.hideProjects) stats.topProjects = [];
  if (o.json) { console.log(JSON.stringify(stats, null, 2)); return; }
  if (!stats.apiCalls) {
    if (o.pretty) {
      console.error(`No Claude Code usage found for ${o.year} in ~/.claude/projects. Try --demo to see the cards with sample data.`);
      process.exitCode = 2; return;
    }
    console.log(JSON.stringify({ error: `No Claude Code usage found for ${o.year}.`, filesScanned: stats.filesScanned, coverage: stats.coverage }, null, 2));
    process.exitCode = 2; return;
  }
  const out = path.resolve(o.out || path.join(process.cwd(), `claude-wrapped-${o.year}`));
  fs.mkdirSync(out, { recursive: true });
  const chrome = o.png ? findChrome() : null;
  const cards = [];
  for (const style of o.styles) for (const format of o.formats) {
    const [W, H] = FORMATS[format];
    const name = `${style}-${format}`;
    const svg = renderCard(style, format, stats, o);
    const svgFile = path.join(out, name + ".svg");
    fs.writeFileSync(svgFile, svg);
    let pngFile = null;
    if (chrome && toPng(chrome, svgFile, path.join(out, name + ".png"), W, H)) pngFile = path.join(out, name + ".png");
    cards.push({ style, format, name, W, H, svg, svgFile, pngFile });
  }
  const { daily, ...rest } = stats;
  fs.writeFileSync(path.join(out, "stats.json"), JSON.stringify(stats, null, 2));
  const html = path.join(out, "index.html");
  fs.writeFileSync(html, gallery(stats, cards));
  if (o.open) {
    const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", html] : [html];
    try { spawn(cmd, args, { detached: true, stdio: "ignore" }).unref(); } catch { /* ignore */ }
  }
  if (o.pretty) { console.log(pretty(stats, out, html, cards, chrome, o.png)); return; }
  console.log(JSON.stringify({
    outputDir: out, gallery: html,
    pngs: cards.filter((c) => c.pngFile).map((c) => c.pngFile),
    pngNote: chrome ? undefined : "No Chrome/Edge found for PNG export; open the gallery and use the Download PNG buttons.",
    summary: { ...rest, totalCompact: compact(stats.totals.total), topProjects: stats.topProjects.slice(0, 3) },
  }, null, 2));
}

main().catch((e) => { console.error(e.stack || String(e)); process.exit(1); });
