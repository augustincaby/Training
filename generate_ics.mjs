#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PLAN_JSX_PATH = path.join(__dirname, "olympic-tri-2027-plan.jsx");
const ICS_OUT_PATH = path.join(__dirname, "olympic-tri-2027-plan.ics");

const EXCLUDED_SPORTS = new Set(["lift", "rest"]);

const SPORT_EMOJI = {
  swim: "🏊",
  bike: "🚴",
  run: "🏃",
  brick: "🔁",
  race: "🏁",
  ski: "⛷️",
};

const graphemeSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

function escapeIcsText(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldIcsLine(line) {
  if (Buffer.byteLength(line, "utf8") <= 75) return line;
  const chunks = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const { segment } of graphemeSegmenter.segment(line)) {
    const segBytes = Buffer.byteLength(segment, "utf8");
    if (currentBytes + segBytes > limit && current.length > 0) {
      chunks.push(current);
      current = segment;
      currentBytes = segBytes;
      limit = 74;
    } else {
      current += segment;
      currentBytes += segBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join("\r\n ");
}

function loadPlanData(jsxPath) {
  const src = fs.readFileSync(jsxPath, "utf8");
  const exportMatch = /^export\s+default\s+/m.exec(src);
  if (!exportMatch) {
    throw new Error(`Could not find \`export default\` in ${jsxPath}`);
  }
  const dataCode = src
    .slice(0, exportMatch.index)
    .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, "");

  const ctx = {};
  vm.runInNewContext(
    `${dataCode}\nthis.__plan = { SPORT, DAYS, SEASON_START, PHASES, WEEKS };`,
    ctx,
    { filename: path.basename(jsxPath) }
  );
  return ctx.__plan;
}

function parseExistingEvents(icsPath) {
  const prevEvents = new Map();
  if (!fs.existsSync(icsPath)) return prevEvents;

  const raw = fs.readFileSync(icsPath, "utf8");
  const unfolded = raw.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  let inEvent = false;
  let eventLines = [];

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      eventLines = [];
    } else if (line === "END:VEVENT") {
      if (inEvent) {
        let uid = null;
        let dtstamp = null;
        let sequence = 0;
        const canonicalLines = [];

        for (const evLine of eventLines) {
          if (evLine.startsWith("UID:")) {
            uid = evLine.slice(4);
            canonicalLines.push(evLine);
          } else if (evLine.startsWith("DTSTAMP:")) {
            dtstamp = evLine.slice(8);
          } else if (evLine.startsWith("SEQUENCE:")) {
            const parsed = Number.parseInt(evLine.slice(9), 10);
            sequence = Number.isFinite(parsed) ? parsed : 0;
          } else if (evLine !== "") {
            canonicalLines.push(evLine);
          }
        }

        if (uid) {
          prevEvents.set(uid, {
            canonical: canonicalLines.join("\n"),
            dtstamp,
            sequence,
          });
        }
      }
      inEvent = false;
      eventLines = [];
    } else if (inEvent) {
      eventLines.push(line);
    }
  }

  return prevEvents;
}

function formatUtcTimestamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function main() {
  const { SPORT, SEASON_START, WEEKS } = loadPlanData(PLAN_JSX_PATH);
  const y0 = SEASON_START.getFullYear();
  const m0 = SEASON_START.getMonth();
  const d0 = SEASON_START.getDate();

  function icsDate(dayOffset) {
    const dt = new Date(Date.UTC(y0, m0, d0 + dayOffset));
    const y = String(dt.getUTCFullYear()).padStart(4, "0");
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}${m}${d}`;
  }

  const prevEvents = parseExistingEvents(ICS_OUT_PATH);
  const nowUtc = formatUtcTimestamp(new Date());

  const calLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//augustincaby//Olympic Tri 2027 Plan//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `NAME:${escapeIcsText("Olympic Tri 2027 — Training Plan")}`,
    `X-WR-CALNAME:${escapeIcsText("Olympic Tri 2027 — Training Plan")}`,
    `X-WR-CALDESC:${escapeIcsText(
      "32-week Olympic triathlon and sub-40 10 km training plan (Sep 2026 – May 2027). Sessions only (no strength slots or rest days)."
    )}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
  ];

  const perDateSportCount = new Map();
  let eventCount = 0;

  for (const w of WEEKS) {
    for (let d = 0; d < w.days.length; d++) {
      const offset = (w.num - 1) * 7 + d;
      const dateStr = icsDate(offset);
      const nextDateStr = icsDate(offset + 1);

      for (const s of w.days[d]) {
        if (EXCLUDED_SPORTS.has(s.sport)) continue;

        const key = `${dateStr}:${s.sport}`;
        const count = (perDateSportCount.get(key) || 0) + 1;
        perDateSportCount.set(key, count);

        const uid = `tri2027-${dateStr}-${s.sport}-${count}@augustincaby.github.io`;
        const sportLabel = SPORT[s.sport]?.label || s.sport;
        const emoji = SPORT_EMOJI[s.sport] || "";
        const summary = `${emoji ? `${emoji} ` : ""}${s.title}${s.dur > 0 ? ` (${s.dur} min)` : ""}`;

        const descParts = [
          `Week ${w.num} · ${w.phase.name}${w.flag ? ` (${w.flag})` : ""}`,
          `${sportLabel}${s.dur > 0 ? ` · ${s.dur} min` : ""}${
            s.intensity && s.intensity !== "—" ? ` · ${s.intensity}` : ""
          }`,
        ];
        if (s.blocks && s.blocks.length > 0) {
          descParts.push("", "Workout:", ...s.blocks.map((b) => `• ${b}`));
        }
        if (s.note) {
          descParts.push("", "Notes:", s.note);
        }
        if (w.focus) {
          descParts.push("", `Week focus: ${w.focus}`);
        }
        const description = descParts.join("\n");

        const canonicalLines = [
          `UID:${uid}`,
          `DTSTART;VALUE=DATE:${dateStr}`,
          `DTEND;VALUE=DATE:${nextDateStr}`,
          `SUMMARY:${escapeIcsText(summary)}`,
          `DESCRIPTION:${escapeIcsText(description)}`,
          `CATEGORIES:${escapeIcsText(sportLabel)},Training`,
          "STATUS:CONFIRMED",
          "TRANSP:TRANSPARENT",
        ];
        const canonical = canonicalLines.join("\n");

        const prev = prevEvents.get(uid);
        let dtstamp = nowUtc;
        let sequence = 0;
        if (prev && prev.canonical === canonical) {
          dtstamp = prev.dtstamp || nowUtc;
          sequence = prev.sequence;
        } else if (prev) {
          sequence = prev.sequence + 1;
          dtstamp = nowUtc;
        }

        calLines.push(
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART;VALUE=DATE:${dateStr}`,
          `DTEND;VALUE=DATE:${nextDateStr}`,
          `SUMMARY:${escapeIcsText(summary)}`,
          `DESCRIPTION:${escapeIcsText(description)}`,
          `CATEGORIES:${escapeIcsText(sportLabel)},Training`,
          "STATUS:CONFIRMED",
          "TRANSP:TRANSPARENT",
          `SEQUENCE:${sequence}`,
          "END:VEVENT"
        );
        eventCount += 1;
      }
    }
  }

  calLines.push("END:VCALENDAR");

  const output = `${calLines.map(foldIcsLine).join("\r\n")}\r\n`;
  fs.writeFileSync(ICS_OUT_PATH, output, "utf8");
  console.log(`Generated ${eventCount} events -> ${ICS_OUT_PATH}`);
}

main();
