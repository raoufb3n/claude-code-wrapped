// Renders Spotify Wrapped-style cards as standalone SVG (fonts embedded, so they rasterize anywhere).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "fonts");
const FONTS = {
  "ese-500": ["Wrapped Sans", 500, "encode-sans-expanded-latin-500-normal.woff2"],
  "ese-800": ["Wrapped Sans", 800, "encode-sans-expanded-latin-800-normal.woff2"],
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

export const STYLES = ["glow", "glow-streak", "model-twin", "top-artist"];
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
function svg(W, H, fonts, body, defs = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><style>${fontFaces(fonts)}</style>${defs}</defs>${body}</svg>`;
}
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

// Shared footer: CLAUDE CODE/WRAPPED (or --handle) on the right, pixel mascot on the left.
function footer(o, fill, footY, mascotY) {
  const foot = (o.handle || "CLAUDE CODE/WRAPPED").toUpperCase();
  const fSize = Math.min(48.06, 640 / Math.max(1, textW(foot, "fig700", 1, -0.024)));
  return `<text x="1014.19" y="${(footY + 45.3 + 28.75 + 48.06 * 0.35).toFixed(1)}" text-anchor="end" font-family="'Wrapped Body', sans-serif" font-weight="700" font-size="${fSize.toFixed(2)}" letter-spacing="-1.167" fill="${fill}">${esc(foot)}</text>` +
    mascot(54, mascotY, fill, "#1f1f1f");
}
// One line of text centered on x, with its Figma line box starting at `top`.
const line = (x, top, lh, size, txt, { family = "'Wrapped Body', sans-serif", weight = 400, fill, track = 0, anchor = "middle" } = {}) =>
  `<text x="${x}" y="${(top + lh / 2 + size * 0.35).toFixed(1)}" text-anchor="${anchor}" font-family="${family}" font-weight="${weight}" font-size="${size.toFixed(2)}" letter-spacing="${track}" fill="${fill}" xml:space="preserve">${esc(txt)}</text>`;
const shrink = (txt, font, size, maxW, track = 0) => Math.min(size, size * maxW / Math.max(1, textW(txt, font, size, track)));

// ---------- style 3: model-twin (Figma frame "Story/audio-twin") ----------
function modelTwin(s, o, W, H) {
  const post = H === W;
  const fill = "#d5ed8f";
  const model = (s.models[0]?.name || "Claude").toUpperCase();
  const project = s.topProjects[0]?.name;
  const cells = [
    ["Peak Hour", hourLabel(s.peakHour), 305, 859],
    ["Longest Streak", `${s.longestStreak} day${s.longestStreak === 1 ? "" : "s"}`, 774, 859],
    project ? ["Top Project", project, 305, 1031] : ["Busiest Day", s.busiestDay ? niceDate(s.busiestDay.date) : "–", 305, 1031],
    ["Favourite Day", s.favWeekday || "–", 774, 1031],
  ];
  const c = [];
  c.push(line(540, 528.69, 57.5, 47.8, "My Model Twin", { weight: 700, fill }));
  c.push(line(540, 650.69, 48.5, 35.44, "Spent the most time with:", { fill, track: -0.312 }));
  c.push(line(540, 717.58, 76.5, shrink(model, "fig700", 63.66, 900), model, { weight: 700, fill, track: -0.778 }));
  for (const [label, value, x, top] of cells) {
    c.push(line(x, top, 48.5, 35.5, label, { fill, track: -0.3 }));
    c.push(line(x, top + 65, 58, shrink(value, "ese800", 48.5, 420, -0.5), value, { family: SANS, weight: 800, fill, track: -0.5 }));
  }
  // The square post has no Figma frame: the story layout is scaled to fit between the twin icon and the footer.
  const body = post ? `<g transform="translate(108 -52) scale(0.8)">${c.join("")}</g>` : c.join("");
  const footY = post ? 920 : 1760.6;
  return svg(W, H, ["ese-800", "fig-400", "fig-700"],
    `<rect width="${W}" height="${H}" fill="#1f1f1f"/><image href="${asset("bg-twin.jpg", "image/jpeg")}" x="0" y="${post ? -120 : 0}" width="1080" height="1920" preserveAspectRatio="none"/>` +
    body + footer(o, fill, footY, footY + 14.4));
}

// ---------- style 4: top-artist (Figma frame "Story/artist-1", ArtistCard) ----------
function topArtist(s, o, W, H) {
  const post = H === W;
  const fill = "#a8a7fb", white = "#f9fdfe", ink = "#111";
  const wide = SANS;
  const sessions = full(s.sessions);
  const card = [
    `<image href="${asset("artist-card.webp", "image/webp")}" x="0" y="0" width="900" height="1260"/>`,
    `<image href="${asset("artist-photo.webp", "image/webp")}" x="69.5" y="70" width="602" height="602"/>`,
    line(45, 765.59, 203.54, 169.62, "CLAUDE", { weight: 700, fill: white, track: -2, anchor: "start" }),
    line(45, 1061.31, 30.9, 25.75, "TOKENS BURNED", { family: wide, weight: 800, fill: white, track: -1.125, anchor: "start" }),
    line(45, 1093.05, 98.11, 81.76, compact(s.totals.total), { family: wide, weight: 800, fill: white, track: -1.75, anchor: "start" }),
    line(342, 1061.27, 30.71, 25.59, "SESSIONS", { family: wide, weight: 800, fill: white, track: -1, anchor: "start" }),
    line(342, 1093.53, 95.75, shrink(sessions, "ese800", 79.79, 400, -1), sessions, { family: wide, weight: 800, fill: white, track: -1, anchor: "start" }),
    // vertical labels on the card's right edge, read top to bottom
    `<text transform="translate(833.4 637.15) rotate(90)" font-family="${wide}" font-weight="500" font-size="25.68" letter-spacing="-0.462" fill="${ink}">1ST TOP ARTIST</text>`,
    `<text transform="translate(835.4 1143.8) rotate(90)" text-anchor="middle" font-family="'Wrapped Body', sans-serif" font-weight="700" font-size="25.68" letter-spacing="-0.5" fill="${ink}">${esc(String(s.activeDays))}</text>`,
  ].join("");
  const content =
    line(540, 146.59, 57, 47.4, "My Top Artist", { family: wide, weight: 800, fill, track: 0.25 }) +
    // card is 900x1260, centered in its 951.97x1296.58 Figma box and tilted 2.4°
    `<g transform="translate(539.5 947.5) rotate(2.4) translate(-450 -630)">${card}</g>`;
  const body = post ? `<g transform="translate(226.8 -24.7) scale(0.58)">${content}</g>` : content;
  const footY = post ? 920 : 1760;
  return svg(W, H, ["ese-500", "ese-800", "fig-400", "fig-700"],
    `<rect width="${W}" height="${H}" fill="#1f1f1f"/><image href="${asset("bg-artist.jpg", "image/jpeg")}" x="0" y="${post ? -420 : 0}" width="1080" height="1920" preserveAspectRatio="none"/>` +
    body + footer(o, fill, footY, footY + 8));
}

const RENDER = { glow, "glow-streak": glowStreak, "model-twin": modelTwin, "top-artist": topArtist };
export function renderCard(style, format, stats, opts = {}) {
  const [W, H] = FORMATS[format];
  return RENDER[style](stats, opts, W, H);
}
