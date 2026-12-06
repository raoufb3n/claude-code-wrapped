// Reads Claude Code session transcripts and totals token usage for one year.
// Transcripts live in <config>/projects/<project>/<session>.jsonl (plus subagent
// transcripts in nested folders). Each assistant line carries message.usage.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";

export function configDirs() {
  const dirs = [];
  if (process.env.CLAUDE_CONFIG_DIR) {
    for (const d of process.env.CLAUDE_CONFIG_DIR.split(path.delimiter)) if (d) dirs.push(d);
  }
  dirs.push(path.join(os.homedir(), ".claude"));
  dirs.push(path.join(os.homedir(), ".config", "claude"));
  return [...new Set(dirs.map((d) => path.resolve(d)))].filter((d) => fs.existsSync(d));
}

function walkJsonl(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkJsonl(p, out);
    else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

export function readCleanupPeriodDays(dirs) {
  for (const d of dirs) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(d, "settings.json"), "utf8"));
      if (typeof s.cleanupPeriodDays === "number") return s.cleanupPeriodDays;
    } catch { /* no settings file */ }
  }
  return null; // Claude Code default is 30 days
}

export function prettyModel(id) {
  if (!id) return "Unknown";
  let m = id.match(/claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?/i);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? "." + m[3] : ""}`;
  m = id.match(/claude-(\d+)(?:-(\d))?-(opus|sonnet|haiku)/i);
  if (m) return `${cap(m[3])} ${m[1]}${m[2] ? "." + m[2] : ""}`;
  return id.replace(/^claude-/, "");
}
const cap = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function collect({ year, dirs = configDirs() }) {
  const files = dirs.flatMap((d) => walkJsonl(path.join(d, "projects")));
  // message.id + requestId -> merged record. Claude Code writes one line per content
  // block of a response, each repeating the usage, so we dedupe and keep the max.
  const calls = new Map();
  let earliestAny = null;

  for (const file of files) {
    const rl = readline.createInterface({ input: fs.createReadStream(file, "utf8"), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.includes('"usage"')) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      const msg = o.message;
      const u = msg && msg.usage;
      if (!u || !o.timestamp) continue;
      if (msg.model === "<synthetic>") continue;
      const t = new Date(o.timestamp);
      if (isNaN(t)) continue;
      if (!earliestAny || t < earliestAny) earliestAny = t;
      if (t.getFullYear() !== year) continue;
      const key = msg.id || o.requestId ? `${msg.id || ""}:${o.requestId || ""}` : `${file}:${o.uuid}`;
      const rec = calls.get(key) || {
        t, model: msg.model, session: o.sessionId || path.basename(file, ".jsonl"),
        project: o.cwd ? path.basename(o.cwd) : path.basename(path.dirname(file)),
        input: 0, output: 0, cacheWrite: 0, cacheRead: 0,
      };
      rec.input = Math.max(rec.input, u.input_tokens || 0);
      rec.output = Math.max(rec.output, u.output_tokens || 0);
      rec.cacheWrite = Math.max(rec.cacheWrite, u.cache_creation_input_tokens || 0);
      rec.cacheRead = Math.max(rec.cacheRead, u.cache_read_input_tokens || 0);
      calls.set(key, rec);
    }
  }
  return summarize([...calls.values()], { year, files: files.length, earliestAny, cleanupPeriodDays: readCleanupPeriodDays(dirs) });
}

export function summarize(records, { year, files = 0, earliestAny = null, cleanupPeriodDays = null }) {
  const totals = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0 };
  const sessions = new Set();
  const days = new Map();
  const projects = new Map();
  const models = new Map();
  const hours = new Array(24).fill(0);
  const weekdays = new Array(7).fill(0);
  let first = null, last = null;

  for (const r of records) {
    const sum = r.input + r.output + r.cacheWrite + r.cacheRead;
    totals.input += r.input; totals.output += r.output;
    totals.cacheWrite += r.cacheWrite; totals.cacheRead += r.cacheRead; totals.total += sum;
    sessions.add(r.session);
    const dk = dayKey(r.t);
    days.set(dk, (days.get(dk) || 0) + sum);
    projects.set(r.project, (projects.get(r.project) || 0) + sum);
    const m = prettyModel(r.model);
    models.set(m, (models.get(m) || 0) + sum);
    hours[r.t.getHours()] += 1;
    weekdays[r.t.getDay()] += 1;
    if (!first || r.t < first) first = r.t;
    if (!last || r.t > last) last = r.t;
  }

  const sortDesc = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]);
  const dayList = [...days.keys()].sort();
  let streak = 0, run = 0, prev = null;
  for (const d of dayList) {
    const cur = new Date(d + "T12:00:00");
    run = prev && (cur - prev) / 864e5 === 1 ? run + 1 : 1;
    streak = Math.max(streak, run);
    prev = cur;
  }
  const busiest = sortDesc(days)[0] || null;
  const peakHour = records.length ? hours.indexOf(Math.max(...hours)) : null;
  const wdNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const favWeekday = records.length ? wdNames[weekdays.indexOf(Math.max(...weekdays))] : null;

  // Coverage: Claude Code deletes transcripts older than cleanupPeriodDays (default 30),
  // so the data may only reach back part of the year.
  const startOfYear = new Date(year, 0, 1);
  const partial = !!first && (first - startOfYear) / 864e5 > 14;

  return {
    year,
    generatedAt: new Date().toISOString(),
    filesScanned: files,
    apiCalls: records.length,
    totals,
    sessions: sessions.size,
    activeDays: days.size,
    longestStreak: streak,
    busiestDay: busiest ? { date: busiest[0], tokens: busiest[1] } : null,
    peakHour,
    favWeekday,
    topProjects: sortDesc(projects).slice(0, 5).map(([name, tokens]) => ({ name, tokens })),
    projectCount: projects.size,
    models: sortDesc(models).map(([name, tokens]) => ({ name, tokens, share: totals.total ? tokens / totals.total : 0 })),
    daily: Object.fromEntries([...days.entries()].sort()),
    coverage: {
      from: first ? dayKey(first) : null,
      to: last ? dayKey(last) : null,
      partial,
      earliestTranscript: earliestAny ? dayKey(earliestAny) : null,
      cleanupPeriodDays,
    },
  };
}

// Sample data for previews and tests (no real logs needed).
export function demoStats(year) {
  const recs = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const projects = ["nafida-design-system", "portfolio-site", "content-library", "api-gateway", "dotfiles"];
  const models = ["claude-opus-4-5-20251101", "claude-sonnet-4-5-20250929", "claude-haiku-4-5-20251001"];
  for (let d = 0; d < 340; d++) {
    if (rnd() < 0.25) continue;
    const day = new Date(year, 0, 1 + d);
    const n = Math.floor(rnd() * 60) + 5;
    for (let i = 0; i < n; i++) {
      const t = new Date(day); t.setHours(9 + Math.floor(rnd() * 14), Math.floor(rnd() * 60));
      const p = projects[Math.min(4, Math.floor(rnd() * rnd() * 6))];
      const m = models[rnd() < 0.62 ? 0 : rnd() < 0.85 ? 1 : 2];
      recs.push({ t, model: m, session: `${d}-${Math.floor(i / 12)}`, project: p,
        input: Math.floor(rnd() * 400), output: Math.floor(rnd() * 2500),
        cacheWrite: Math.floor(rnd() * 9000), cacheRead: Math.floor(rnd() * 55000) });
    }
  }
  const s = summarize(recs, { year, files: 0, cleanupPeriodDays: 365 });
  s.demo = true;
  return s;
}
