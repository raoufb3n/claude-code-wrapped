// Renders Wrapped-style cards as standalone SVG (fonts embedded, so they rasterize anywhere).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "fonts");
const FONTS = {
  "ese-500": ["Wrapped Sans", 500, "encode-sans-expanded-latin-500-normal.woff2"],
  "ese-800": ["Wrapped Sans", 800, "encode-sans-expanded-latin-800-normal.woff2"],
  "jbm-400": ["Wrapped Mono", 400, "jetbrains-mono-latin-400-normal.woff2"],
  "jbm-700": ["Wrapped Mono", 700, "jetbrains-mono-latin-700-normal.woff2"],
  "ese-900": ["Wrapped Sans", 900, "encode-sans-expanded-latin-900-normal.woff2"],
  "fig-400": ["Wrapped Body", 400, "figtree-latin-400-normal.woff2"],
  "fig-700": ["Wrapped Body", 700, "figtree-latin-700-normal.woff2"],
};
const fontCache = {};
function fontFaces(keys) {
  return keys.map((k) => {
    const [family, weight, file] = FONTS[k];
    fontCache[k] ??= fs.readFileSync(path.join(FONT_DIR, file)).toString("base64");
    return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fontCache[k]}) format('woff2');}`;
  }).join("");
}
const SANS = "'Wrapped Sans', 'Arial Black', sans-serif";
const MONO = "'Wrapped Mono', ui-monospace, Menlo, monospace";

export const STYLES = ["glow", "glow-streak", "terminal", "receipt"];
export const FORMATS = { story: [1080, 1920], post: [1080, 1080] };

// ---------- helpers ----------
export function compact(n) {
  const units = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [v, u] of units) {
    if (n >= v) {
      const x = n / v;
      return (x >= 100 ? Math.round(x) : x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + u;
    }
  }
  return String(Math.round(n));
}
const full = (n) => Math.round(n).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
// rough advance widths (em) used to keep text inside its box
const EM = { sans800: 0.74, sans500: 0.6, mono: 0.6 };
const fit = (text, maxW, maxSize, em) => Math.floor(Math.min(maxSize, maxW / (String(text).length * em)));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const niceDate = (k) => { const [, m, d] = k.split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };
const hourLabel = (h) => (h == null ? "–" : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`);
// War and Peace: ~587k words, roughly 780k tokens.
const warAndPeace = (t) => Math.max(1, Math.round(t / 780000));

// Two-line body with **bold** support. Lines separated by "|".
function richLines(str) {
  return str.split("|").map((line) => line.trim().split(/(\*\*[^*]+\*\*)/).filter(Boolean)
    .map((part) => part.startsWith("**") ? { b: true, t: part.slice(2, -2) } : { b: false, t: part }));
}
function richText(lines, { x, y, size, lh, fill, anchor = "middle", family = SANS, w1 = 500, w2 = 800 }) {
  return lines.map((parts, i) => `<text x="${x}" y="${y + i * lh}" text-anchor="${anchor}" font-family="${family}" font-size="${size}" fill="${fill}">${
    parts.map((p) => `<tspan font-weight="${p.b ? w2 : w1}">${esc(p.t)}</tspan>`).join("")}</text>`).join("");
}

function svg(W, H, fonts, body, defs = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><style>${fontFaces(fonts)}</style>${defs}</defs>${body}</svg>`;
}
const grain = (id, opacity = 0.09) =>
  `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/>` +
  `<feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${opacity * 3} -${opacity}"/></filter>`;

function defaultBody(s, o) {
  if (o.tagline) return o.tagline;
  const since = s.coverage.partial && s.coverage.from ? ` since ${niceDate(s.coverage.from)}` : ` in ${s.year}`;
  return `That's about **${full(warAndPeace(s.totals.total))} copies** of War and Peace, across **${full(s.sessions)} sessions**${since}.`;
}

// ---------- style 1: glow (the user's Figma design, frames "Story/minutes" and "Story/listening-age") ----------
const ASSET_DIR = path.join(FONT_DIR, "..", "glow");
const assetCache = {};
const asset = (file, mime) => (assetCache[file] ??= `data:${mime};base64,${fs.readFileSync(path.join(ASSET_DIR, file)).toString("base64")}`);
const WIDTHS = JSON.parse(fs.readFileSync(path.join(FONT_DIR, "widths.json"), "utf8"));
const textW = (t, font, size, tracking = 0) => [...String(t)].reduce((w, ch) => w + (WIDTHS[font][ch] ?? 0.6) * size + tracking, 0) - tracking;

// Word-wrap rich text (parts with bold flags) into lines no wider than maxW.
function wrapRich(str, size, maxW, tracking) {
  const words = [];
  for (const line of richLines(str)) {
    line.forEach((p) => p.t.split(/(\s+)/).filter((x) => x).forEach((w) => words.push({ b: p.b, t: w })));
    words.push({ br: true });
  }
  const lines = [[]];
  let w = 0;
  for (const word of words) {
    if (word.br) { if (lines.at(-1).length) { lines.push([]); w = 0; } continue; }
    const ww = textW(word.t, word.b ? "fig700" : "fig400", size, tracking);
    if (w + ww > maxW && word.t.trim() && lines.at(-1).length) { lines.push([]); w = 0; }
    if (!lines.at(-1).length && !word.t.trim()) continue;
    lines.at(-1).push(word); w += ww;
  }
  return lines.map((l) => { while (l.length && !l.at(-1).t.trim()) l.pop(); return l; }).filter((l) => l.length);
}

// Pixel mascot from the footer of the design, drawn on a 131-unit grid.
const MASCOT = [[17, 28, 97, 64], [1, 60, 129, 16], [25, 92, 8, 17], [42, 92, 8, 17], [82, 92, 8, 17], [98, 92, 8, 17]];
const mascot = (x, y, fill, bg) => `<g transform="translate(${x} ${y})">${MASCOT.map(([a, b, w, h]) => `<rect x="${a}" y="${b}" width="${w}" height="${h}" fill="${fill}"/>`).join("")}` +
  `<rect x="33" y="44" width="8" height="15" fill="${bg}"/><rect x="90" y="44" width="8" height="15" fill="${bg}"/></g>`;

function glowFilter(id, rgb, layers) {
  return `<filter id="${id}" x="-40%" y="-60%" width="180%" height="220%">` +
    layers.map(([sd, a], i) => `<feGaussianBlur in="SourceAlpha" stdDeviation="${sd}" result="b${i}"/><feFlood flood-color="rgb(${rgb})" flood-opacity="${a}"/><feComposite in2="b${i}" operator="in" result="s${i}"/>`).join("") +
    `<feMerge>${layers.map((_, i) => `<feMergeNode in="s${layers.length - 1 - i}"/>`).join("")}<feMergeNode in="SourceGraphic"/></feMerge></filter>`;
}

const GLOW_THEMES = {
  lime: { bg: "bg-lime.jpg", title: "#d5ed8f", number: "#d2ea84", body: "#d5ed8f", rgb: "204,235,117",
    layers: [[6, 0.08], [30, 0.3], [60, 0.5]], titleImg: "title-tokens.png",
    titleY: 679, numTop: 767.44, numLH: 378, numSize: 274.92, numTrack: -5.8, bodyTop: 1173, mascot: true, mascotX: 54 },
  purple: { bg: "bg-purple.jpg", title: "#a8a7fb", number: "#a3a1f3", body: "#a8a7fb", rgb: "163,161,249",
    layers: [[6, 0.1], [60, 0.75]], titleTop: 573.61, titleLH: 76, titleSize: 63.42,
    numTop: 586.42, numLH: 708, numSize: 515.02, numTrack: -18, bodyTop: 1235.27, mascot: true, mascotX: 51,
    // the square post has no Figma frame for this card, so the number is scaled down to fit
    post: { titleTop: 535, numTop: 600, numLH: 500, numSize: 380, bodyTop: 1150 } },
};
// Spotify Mix Ultra is narrower than Encode Sans Expanded Black, so the number is squeezed horizontally to match.
const NUM_SQUEEZE = 0.85;

function glowCard(theme, { title, value, body }, o, W, H) {
  const post = H === W;
  const t = { ...GLOW_THEMES[theme], ...(post ? GLOW_THEMES[theme].post : {}) };
  const dy = post ? -390 : 0;            // the LinkedIn frame moves content up 390px
  const bgY = post ? -260 : 0;           // and the background 260px
  const footY = post ? 920 : 1758.6;
  const fid = `ng-${theme}`;
  const out = [];
  out.push(`<rect width="${W}" height="${H}" fill="#1f1f1f"/><image href="${asset(t.bg, "image/jpeg")}" x="0" y="${bgY}" width="1080" height="1920" preserveAspectRatio="none"/>`);

  // title
  const useImg = t.titleImg && !o.title && theme === "lime";
  if (useImg) {
    out.push(`<image href="${asset(t.titleImg, "image/png")}" x="113.5" y="${t.titleY + dy}" width="853" height="58"/>`);
  } else {
    const tt = o.title && theme === "lime" ? o.title : title;
    const size = Math.min(t.titleSize || 63.42, 900 / Math.max(1, textW(tt, "ese800", 1, -0.01)));
    const top = (t.titleTop ?? t.titleY - 8) + dy, lh = t.titleLH || 76;
    out.push(`<text x="540" y="${top + lh / 2 + size * 0.37}" text-anchor="middle" font-family="${SANS}" font-weight="800" font-size="${size.toFixed(2)}" letter-spacing="-0.6" fill="${t.title}">${esc(tt)}</text>`);
  }

  // big number
  let size = t.numSize;
  const natural = textW(value, "ese900", size, t.numTrack) * NUM_SQUEEZE;
  if (natural > 960) size *= 960 / natural;
  const baseline = t.numTop + dy + t.numLH / 2 + (t.numSize * 0.74) / 2 - (t.numSize - size) * 0.37;
  out.push(`<g transform="translate(540 ${baseline.toFixed(1)}) scale(${NUM_SQUEEZE} 1)"><text x="0" y="0" text-anchor="middle" font-family="${SANS}" font-weight="900" font-size="${size.toFixed(2)}" letter-spacing="${t.numTrack}" fill="${t.number}" filter="url(#${fid})">${esc(value)}</text></g>`);

  // body
  const bSize = 47.32, bLH = 65, track = -0.667;
  const lines = wrapRich(body, bSize, 854, track);
  lines.forEach((ln, i) => {
    const y = t.bodyTop + dy + bLH / 2 + bSize * 0.35 + i * bLH;
    out.push(`<text x="540" y="${y.toFixed(1)}" text-anchor="middle" font-family="'Wrapped Body', sans-serif" font-size="${bSize}" letter-spacing="${track}" fill="${t.body}" xml:space="preserve">${
      ln.map((w) => `<tspan font-weight="${w.b ? 700 : 400}">${esc(w.t)}</tspan>`).join("")}</text>`);
  });

  // footer
  const foot = (o.handle || "CLAUDE CODE/WRAPPED").toUpperCase();
  const fSize = Math.min(48.06, 640 / Math.max(1, textW(foot, "fig700", 1, -0.024)));
  out.push(`<text x="1014.19" y="${(footY + 45.3 + 28.75 + 48.06 * 0.35).toFixed(1)}" text-anchor="end" font-family="'Wrapped Body', sans-serif" font-weight="700" font-size="${fSize.toFixed(2)}" letter-spacing="-1.167" fill="${t.body}">${esc(foot)}</text>`);
  if (t.mascot) out.push(mascot(t.mascotX, footY + 9.4, t.body, "#1f1f1f"));

  return svg(W, H, ["ese-800", "ese-900", "fig-400", "fig-700"], out.join("\n"), glowFilter(fid, t.rgb, t.layers));
}

function glow(s, o, W, H) {
  return glowCard("lime", { title: "My Tokens Burned", value: compact(s.totals.total), body: defaultBody(s, o) }, o, W, H);
}
function glowStreak(s, o, W, H) {
  const n = s.longestStreak;
  return glowCard("purple", { title: "My Longest Streak", value: String(n),
    body: `That's **${n} day${n === 1 ? "" : "s"}** in a row of building.` }, o, W, H);
}

// ---------- style 2: terminal ----------
function terminal(s, o, W, H) {
  const story = H > W;
  const clay = "#e8875f", dim = "#8b8b86", fg = "#ecebe6", green = "#9bd36a";
  const m = 56, top = story ? 150 : 70, winH = story ? H - 300 : H - 140;
  const x0 = m + 48;
  let y = top + 140;
  const lh = story ? 54 : 46;
  const fs = story ? 32 : 28;
  const lines = [];
  const line = (html, dy = lh) => { lines.push(`<text x="${x0}" y="${y}" font-family="${MONO}" font-size="${fs}" fill="${fg}">${html}</text>`); y += dy; };
  line(`<tspan fill="${clay}">❯</tspan> claude wrapped --year ${s.year}`);
  line(`<tspan fill="${green}">✓</tspan><tspan fill="${dim}"> ${full(s.sessions)} sessions · ${s.activeDays} days · ${s.projectCount} projects</tspan>`, lh * 1.6);
  line(`<tspan fill="${dim}" font-size="${fs * 0.85}">TOKENS BURNED</tspan>`, 0);
  const big = compact(s.totals.total);
  const bigSize = fit(big, W - 2 * x0, story ? 230 : 190, EM.mono);
  y += bigSize * 0.95;
  lines.push(`<text x="${x0 - 6}" y="${y}" font-family="${MONO}" font-weight="700" font-size="${bigSize}" fill="${clay}">${esc(big)}</text>`);
  y += lh * 1.1;
  line(`<tspan fill="${dim}">= ${full(s.totals.total)} tokens</tspan>`, lh * 1.5);

  const parts = [["cache reads", s.totals.cacheRead], ["cache writes", s.totals.cacheWrite], ["output", s.totals.output], ["input", s.totals.input]];
  const maxV = Math.max(...parts.map((p) => p[1]), 1);
  const barX = x0 + fs * 0.6 * 14, barW = W - m - 48 - barX - fs * 0.6 * 7;
  for (const [label, v] of parts) {
    const w = Math.max(6, (v / maxV) * barW);
    lines.push(`<text x="${x0}" y="${y}" font-family="${MONO}" font-size="${fs * 0.9}" fill="${dim}">${label}</text>` +
      `<rect x="${barX}" y="${y - fs * 0.72}" width="${w}" height="${fs * 0.8}" rx="3" fill="${clay}" opacity="${0.35 + 0.65 * (v / maxV)}"/>` +
      `<text x="${W - m - 48}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="${fs * 0.9}" fill="${fg}">${compact(v)}</text>`);
    y += lh * (story ? 1 : 0.9);
  }
  y += lh * (story ? 0.7 : 0.3);
  const kv = [
    ["top project", o.hideProjects ? "(hidden)" : trunc(s.topProjects[0]?.name || "–", 22)],
    ["main model", s.models[0] ? `${s.models[0].name} (${Math.round(s.models[0].share * 100)}%)` : "–"],
    ["busiest day", s.busiestDay ? `${niceDate(s.busiestDay.date)} · ${compact(s.busiestDay.tokens)}` : "–"],
    ["streak", `${s.longestStreak} days in a row`],
    ["peak hour", hourLabel(s.peakHour)],
  ];
  const kvShow = story ? kv : kv.slice(0, 3);
  for (const [k, v] of kvShow) line(`<tspan fill="${green}">${k.padEnd(12, " ").replace(/ /g, " ")}</tspan> ${esc(v)}`);
  if (story) {
    y += lh * 0.5;
    line(`<tspan fill="${dim}" font-size="${fs * 0.85}">WEEKLY ACTIVITY</tspan>`, lh * 0.5);
    const weeks = new Array(53).fill(0);
    const jan1 = new Date(s.year, 0, 1);
    for (const [k, v] of Object.entries(s.daily || {})) weeks[Math.min(52, Math.floor((new Date(k + "T12:00:00") - jan1) / 864e5 / 7))] += v;
    const wMax = Math.max(...weeks, 1), cw = W - 2 * x0, bh = 170, bw = cw / 53;
    lines.push(weeks.map((v, i) => { const h = v ? Math.max(4, (v / wMax) * bh) : 2; return `<rect x="${x0 + i * bw}" y="${y + bh - h}" width="${bw - 4}" height="${h}" rx="2" fill="${v ? clay : "#3a3a35"}" opacity="${v ? 0.45 + 0.55 * (v / wMax) : 1}"/>`; }).join(""));
    y += bh + lh * 0.6;
    lines.push(`<text x="${x0}" y="${y}" font-family="${MONO}" font-size="${fs * 0.7}" fill="${dim}">Jan</text><text x="${W - m - 48}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="${fs * 0.7}" fill="${dim}">Dec</text>`);
    y += lh * 1.2;
  } else y += lh * 0.4;
  line(`<tspan fill="${clay}">❯</tspan> <tspan fill="${fg}">█</tspan>`);
  const foot = o.handle || "#ClaudeCodeWrapped";
  return svg(W, H, ["jbm-400", "jbm-700"], `
    <rect width="${W}" height="${H}" fill="#151513"/>
    <rect x="${m}" y="${top}" width="${W - 2 * m}" height="${winH}" rx="28" fill="#1f1f1c" stroke="#33332f" stroke-width="2"/>
    <circle cx="${m + 50}" cy="${top + 46}" r="11" fill="#ff5f57"/><circle cx="${m + 86}" cy="${top + 46}" r="11" fill="#febc2e"/><circle cx="${m + 122}" cy="${top + 46}" r="11" fill="#28c840"/>
    <text x="${W / 2}" y="${top + 55}" text-anchor="middle" font-family="${MONO}" font-size="24" fill="${dim}">~/wrapped — ${s.year}</text>
    <line x1="${m}" y1="${top + 90}" x2="${W - m}" y2="${top + 90}" stroke="#33332f" stroke-width="2"/>
    ${lines.join("\n")}
    <text x="${W / 2}" y="${story ? H - 70 : H - 36}" text-anchor="middle" font-family="${MONO}" font-size="28" fill="${dim}">${esc(foot)}</text>`);
}

// ---------- style 3: receipt ----------
function receipt(s, o, W, H) {
  const story = H > W;
  const pw = story ? 860 : 640, px = (W - pw) / 2, py = 0;
  const ink = "#1c1c1a";
  const fs = story ? 34 : 26, lh = story ? 60 : 40;
  const L = px + 50, R = px + pw - 50;
  let y = py + 90;
  const out = [];
  const center = (t, size = fs, weight = 400, dy = lh) => { out.push(`<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${MONO}" font-weight="${weight}" font-size="${size}" fill="${ink}">${esc(t)}</text>`); y += dy; };
  const row = (a, b, weight = 400, size = fs) => { out.push(`<text x="${L}" y="${y}" font-family="${MONO}" font-weight="${weight}" font-size="${size}" fill="${ink}">${esc(a)}</text><text x="${R}" y="${y}" text-anchor="end" font-family="${MONO}" font-weight="${weight}" font-size="${size}" fill="${ink}">${esc(b)}</text>`); y += lh; };
  const rule = () => { out.push(`<line x1="${L}" y1="${y - lh * 0.45}" x2="${R}" y2="${y - lh * 0.45}" stroke="${ink}" stroke-width="2" stroke-dasharray="8 8"/>`); y += lh * 0.4; };
  center("CLAUDE CODE", fs * 1.5, 700, lh * 1.1);
  center("TOKEN RECEIPT", fs, 400, lh);
  const range = s.coverage.from ? `${niceDate(s.coverage.from)} – ${niceDate(s.coverage.to)}, ${s.year}` : `${s.year}`;
  center(range, fs * 0.85, 400, lh * 1.1);
  rule();
  row("INPUT", full(s.totals.input));
  row("OUTPUT", full(s.totals.output));
  row("CACHE WRITES", full(s.totals.cacheWrite));
  row("CACHE READS", full(s.totals.cacheRead));
  rule();
  row("TOTAL", compact(s.totals.total), 700, fs * 1.6);
  y += lh * 0.3;
  rule();
  row("SESSIONS", full(s.sessions));
  row("ACTIVE DAYS", full(s.activeDays));
  if (story) {
    row("STREAK", `${s.longestStreak} DAYS`);
    row("TOP MODEL", (s.models[0]?.name || "–").toUpperCase());
    if (!o.hideProjects) row("TOP PROJECT", trunc(s.topProjects[0]?.name || "–", 16).toUpperCase());
    row("BUSIEST DAY", s.busiestDay ? niceDate(s.busiestDay.date).toUpperCase() : "–");
  } else {
    row("TOP MODEL", (s.models[0]?.name || "–").toUpperCase());
  }
  rule();
  center("THANK YOU FOR BURNING", fs, 700, lh * 0.9);
  center(o.handle || "#ClaudeCodeWrapped", fs * 0.8, 400, lh * 0.6);
  // barcode seeded by the total
  let seed = Math.floor(s.totals.total % 2147483646) + 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bh = story ? 90 : 60;
  let bx = L;
  const bars = [];
  while (bx < R - 6) { const w = 2 + Math.floor(rnd() * 7); if (rnd() > 0.4) bars.push(`<rect x="${bx}" y="${y}" width="${w}" height="${bh}" fill="${ink}"/>`); bx += w + 2 + Math.floor(rnd() * 4); }
  out.push(bars.join(""));
  y += bh + 40;
  const ph = y - py;
  // zigzag bottom edge
  let zig = `M${px} ${py} H${px + pw} V${py + ph}`;
  for (let x = px + pw; x > px; x -= 20) zig += ` L${x - 10} ${py + ph + 14} L${x - 20} ${py + ph}`;
  zig += " Z";
  return svg(W, H, ["jbm-400", "jbm-700"], `
    <rect width="${W}" height="${H}" fill="#e8875f"/>
    <g transform="translate(0 ${Math.round((H - ph - 14) / 2)})">
    <path d="${zig}" transform="translate(10 14)" fill="#000" opacity="0.18"/>
    <path d="${zig}" fill="#f7f3ea"/>
    ${out.join("\n")}</g>
    <rect width="${W}" height="${H}" filter="url(#g3)"/>`, grain("g3", 0.06));
}

const RENDER = { glow, "glow-streak": glowStreak, terminal, receipt };
export function renderCard(style, format, stats, opts = {}) {
  const [W, H] = FORMATS[format];
  return RENDER[style](stats, opts, W, H);
}
