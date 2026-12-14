import React, { useState, useMemo } from "react";

/* ------------------------------------------------------------------ */
/*  DISCIPLINES                                                        */
/* ------------------------------------------------------------------ */

const SPORT = {
  swim:  { label: "Swim",     color: "#0E7C8B", soft: "#DCEFF2" },
  bike:  { label: "Bike",     color: "#A8640C", soft: "#F6E9D4" },
  run:   { label: "Run",      color: "#A82F49", soft: "#F7DFE4" },
  lift:  { label: "Strength", color: "#5C5473", soft: "#E8E5EE" },
  brick: { label: "Brick",    color: "#3B5F3B", soft: "#DFEADF" },
  rest:  { label: "Rest",     color: "#8A949C", soft: "#EDF0F2" },
  race:  { label: "Race",     color: "#16232E", soft: "#D8DEE3" },
  ski:   { label: "Ski",      color: "#4A6FA5", soft: "#E1E8F2" },
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* ------------------------------------------------------------------ */
/*  DATES — week 1 starts Monday 21 Sep 2026                           */
/* ------------------------------------------------------------------ */

const SEASON_START = new Date(2026, 8, 21);

function weekStart(n) {
  const d = new Date(SEASON_START);
  d.setDate(d.getDate() + (n - 1) * 7);
  return d;
}
function dayDate(weekNum, dayIdx) {
  const d = weekStart(weekNum);
  d.setDate(d.getDate() + dayIdx);
  return d;
}
const fmt = (d) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fmtLong = (d) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/* ------------------------------------------------------------------ */
/*  PHASES                                                             */
/* ------------------------------------------------------------------ */

const PHASES = [
  {
    key: "reset", name: "Reset", from: 1, to: 2,
    idea: "Absorb the sprint triathlon. Nothing structured, nothing hard. The 5 km on 3 Oct is a sharpener, not a target.",
  },
  {
    key: "tenk", name: "10 km block", from: 3, to: 7,
    idea: "Run becomes the priority discipline. Bike and swim drop to maintenance so the running load can rise without the total hours going up. Build, taper, race on 8 Nov.",
  },
  {
    key: "break", name: "Break", from: 8, to: 8,
    idea: "One genuinely easy week after the 10 km. This is the week that makes the next twenty possible.",
  },
  {
    key: "base", name: "Aerobic base", from: 9, to: 16,
    idea: "Build the aerobic engine and protect it. Almost everything easy, one quality swim, cadence and torque work on the trainer through the winter.",
  },
  {
    key: "build", name: "Threshold build", from: 17, to: 24,
    idea: "Layer threshold work on top of a stable base. Bike threshold is the biggest lever on your finish time. Swim moves from 100s to continuous 1500.",
  },
  {
    key: "spec", name: "Race specific", from: 25, to: 30,
    idea: "Everything starts to look like race day: race-power bike blocks, bricks, open water, running on tired legs.",
  },
  {
    key: "taper", name: "Taper", from: 31, to: 32,
    idea: "Volume down about 40%, intensity kept short and sharp. Arrive fresh, not fitter.",
  },
];

const phaseOf = (w) => PHASES.find((p) => w >= p.from && w <= p.to);

/* ------------------------------------------------------------------ */
/*  SESSION HELPER                                                     */
/* ------------------------------------------------------------------ */

const S = (sport, title, dur, intensity, blocks, note) => ({
  sport, title, dur, intensity, blocks: blocks || [], note: note || "",
});

const LIFT = (letter) =>
  S("lift", `Strength slot ${letter}`, 20, "Maintenance",
    ["20 minutes, your own choice of lifts", "Kept deliberately unprescribed"],
    "Reserved slot only. Maintenance, not development — keep it well short of failure so it never competes with the endurance work.");

const REST = (txt) =>
  S("rest", "Rest", 0, "—", [], txt || "No training. Sleep is the session.");

const FTP_TEST = (label) =>
  S("bike", "FTP test", 60, "Max sustainable effort",
    ["Go/no-go: test only if the 7-day HRV average is 80 or above and you slept 7.5 h or more the night before. Otherwise move it by a day",
     "20 min progressive warm-up, finishing with 3 × 1 min hard",
     "5 min all-out to clear the legs (optional, feeds into pacing the 20 min)",
     "20 min all-out in free-ride mode (not ERG), as steady as you can hold it. First 3 min about 10 W under your target, then settle",
     "10–15 min easy cool-down"],
    `${label} Take 95% of your 20-minute average power as the new FTP. Pace it evenly — starting 10 W too hot is the single most common way to invalidate the number. Same trainer, similar time of day and fatigue level as the last test, so the comparison is honest.`);

const FTP_TEST_WEEKS = {
  11: "Baseline test — moved from week 9 after a heavy run week. First proper number of this block, taken fresh.",
  12: "Rescheduled from Sat 5 Dec (not done). Last bike session before three weeks of skiing, and a down week so you test fresh. It replaces the September number behind January's threshold targets.",
  17: "Post-holiday test, on Saturday so it doesn't collide with Wednesday's key run. After three weeks off the bike, expect a few watts lost; this number sets the bike targets for February onwards.",
  25: "Post-threshold test — the number that tells you whether the 40 km bike split is on track.",
};
/* FTP tests in these weeks go on Saturday instead of Tuesday. */
const FTP_SATURDAY = [11, 12, 17];

/* Bike-focus weeks 13–14 cancelled: they fall on the ski holiday (16 Dec – 3 Jan), where only running and skiing are possible. */
const BIKE_FOCUS_WEEKS = {};

/* Ski holiday: Wed 16 Dec 2026 – Sun 3 Jan 2027 (weeks 13 from Wednesday, 14 and 15). */
const HOLIDAY_FROM = { 13: 0, 14: 0, 15: 0 };

const RUN_Q = (title, set, floor, purpose, dur) =>
  S("run", title, dur, "10 km pace work",
    ["15 min warm-up at HR 150 or lower, then 4 strides",
     set,
     "10 min cool-down (do the full 10)",
     `Cap: no rep faster than ${floor}/km. Hold back the first 200 m of each rep. On the track use lap pace, not instant pace.`],
    purpose);

/* 10 km on Sun 7 Feb 2027 (Champs-Élysées), goal under 40:00 (4:00/km).
   Revised 9 Dec: goal-pace work starts earlier (it was 4:05–4:08 before), key sessions sit midweek
   rather than the day after the long ride, and the ski holiday (weeks 13–15) carries extra running volume. */
const ALT = "If you're staying above about 1,500 m, add 5–10″/km to the rep pace and run by effort (HR 180–187 on the reps). If the roads are icy, use a treadmill at 1% incline or move the session to a clear road; don't run reps on snow.";
const SKI = "Do it in the morning before skiing, or on a light ski day. Legs heavy from the day before? Do one rep fewer rather than slowing every rep.";
const TENK2 = {
  11: [2, RUN_Q("Threshold re-entry", "4 × 1000 m @ 4:15/km · r 90″", "4:12",
      "Purpose: reopen threshold running after a heavy, tired week. Expect HR of 180–185. If the 7-day HRV average is below 80 that morning, do 3 reps.", 60)],
  12: [2, RUN_Q("Leg speed (down week)", "8 × 400 m @ 3:45/km (89–91″ per lap) · r 90″ jog", "3:40",
      "Purpose: leg speed in a down week. Slightly quicker than your recent 600s and 1000s (3:51–3:57), which suits the shorter reps. Recoveries are 90″, not 60″, because Tuesday's ride was hard. Stop at 6 reps if a lap drifts past 93″ or HR goes above 190 before rep 6.", 45)],
  13: [1, RUN_Q("Race-pace rehearsal", "5 × 1000 m @ 4:02–4:05/km · r 90″", "3:58",
      "Purpose: the last structured session at home before the holiday, and the first time the reps sit close to goal pace. Controlled, not heroic. Expect HR 182–187.", 60)],
  14: [1, RUN_Q("Race-pace endurance (holiday)", "3 × 2000 m @ 4:03–4:05/km · r 2:00", "4:00",
      `Purpose: longer reps at close to goal pace. ${ALT} ${SKI}`, 65)],
  15: [1, RUN_Q("Goal-pace intervals (holiday)", "6 × 1000 m @ 4:00–4:03/km · r 90″", "3:57",
      `Purpose: 6 km at goal pace. ${ALT} ${SKI}`, 65)],
  16: [2, RUN_Q("Leg speed (down week)", "6 × 600 m @ 3:50–3:52/km · r 90″", "3:47",
      "Purpose: leg speed at low volume while you get back on the bike and in the pool.", 50)],
  17: [2, RUN_Q("Goal-pace endurance", "3 × 2000 m @ 4:00–4:03/km · r 2:00", "3:57",
      "Purpose: 6 km at goal pace in long reps. Now on Wednesday, so it no longer follows the long ride.", 65)],
  18: [2, RUN_Q("Big session", "3 × 3000 m @ 4:00–4:03/km · r 2:30", "3:57",
      "Purpose: the key test, 2.5 weeks out. If all three reps hold 4:03 or faster with HR 188 or lower, start the race at 4:00. If they fade to 4:05–4:08, start at 4:03–4:05 and aim for about 40:20. Stop rule: if rep 1 averages above 189 bpm, do 2 reps.", 75)],
  19: [2, RUN_Q("Goal-pace touch", "4 × 1000 m @ 3:57–4:00/km · r 2:00", "3:54",
      "Purpose: feel goal pace one week out without tiring yourself. Stop at 4 reps even if you feel great.", 55)],
};

/* ------------------------------------------------------------------ */
/*  WEEK BUILDER                                                       */
/* ------------------------------------------------------------------ */

function buildWeek(w) {
  const p = phaseOf(w);
  const i = w - p.from;
  let days, focus, flag = null;

  /* ---------------- RESET ---------------- */
  if (p.key === "reset") {
    days = [
      [LIFT("A")],
      [S("bike", "Easy spin", i === 0 ? 40 : 60, "Z2 · 110–130 W",
        [`${i === 0 ? 40 : 60} min continuous, conversational`],
        i === 0
          ? "Flush the legs out. If it feels like work, it's too hard."
          : "Longer than usual on purpose: this carries the aerobic ride that would normally sit on Sunday, since you're away from your bikes this weekend. Same rule as ever — if it feels like work, it's too hard.")],
      [S("run", "Easy run", i === 0 ? 30 : 35, "Z2 · 6:00–6:20/km", [`${i === 0 ? 30 : 35} min easy`], "Keep it genuinely slow."), LIFT("B")],
      [S("swim", "Technique swim", i === 0 ? 35 : 45, "Aerobic",
        i === 0
          ? ["300 m warm-up", "6 × 50 m drill (25 drill / 25 swim)", "200 m easy"]
          : ["300 m warm-up", "6 × 50 m drill (25 drill / 25 swim)", "6 × 100 m @ 1:55 · r20″", "200 m easy"],
        "First quality swim of the season. Feel and catch, not speed.")],
      [LIFT("C"), REST()],
      [S("run", "Shakeout", 25, "Z1–Z2 + strides",
        ["20 min very easy", "4 × 20″ strides @ 178–182 spm"],
        "Short and genuinely easy — you race tomorrow" + (i === 0 ? ", even if it's for fun." : ". Leave the legs fresh."))],
      i === 0
        ? [S("race", "Sprint triathlon with your cousin", 90, "Fun — deliberately not raced",
            ["Swim, bike and run at a comfortable, social effort",
             "No pacing targets, no power targets, no splits to hit"],
            "The whole point is that this one isn't a race. Keep the bike well below the power you held on 20 September and the run conversational — treated that way it's just a pleasant long aerobic day and costs you nothing. Treated as a race six days after the real one, it would put a genuine dent in the following fortnight.")]
        : [S("race", "5 km race", 45, "Hard — sharpener",
            ["15 min warm-up with 4 strides", "5 km hard", "10 min easy jog down"],
            "Run it honestly but don't build a week around it. This is a calibration effort — the time it gives us sets the paces for the whole 10 km block. You raced a sprint a week earlier, so if the legs feel flat, treat the time as a floor rather than a true reading.")],
    ];
    focus = i === 0 ? "Recovery, then a sprint for fun on Sunday" : "5 km sharpener on Sunday · no bike this weekend";
    if (i === 0) flag = "Sprint tri · 27 Sep";
    if (i === 1) flag = "5 km · 4 Oct";
  }

  /* ---------------- 10 KM BLOCK ---------------- */
  else if (p.key === "tenk") {
    const quality = [
      S("run", "Threshold intervals", 60, "10 km pace − 5″/km",
        ["15 min warm-up", "5 × 800 m @ 10 km pace − 5″ · r 2:00 jog", "10 min cool-down"],
        "First hard session of the block. Err on the controlled side — you should finish thinking you could have done one more."),
      S("run", "Threshold intervals", 62, "10 km pace",
        ["15 min warm-up", "4 × 1200 m @ 10 km pace · r 2:30 jog", "10 min cool-down"],
        "Longer reps, same pace. The rep length is the progression, not the speed."),
      S("run", "Threshold intervals", 65, "10 km pace",
        ["15 min warm-up", "6 × 1000 m @ 10 km pace · r 2:00 jog", "10 min cool-down"],
        "The signature session of this block. If the last two reps drift more than 5″, the pace target was too ambitious."),
      S("run", "Race-pace blocks", 65, "10 km pace + 5″/km",
        ["15 min warm-up", "3 × 2000 m @ 10 km pace + 5″ · r 3:00 jog", "10 min cool-down"],
        "Longest continuous race-pace work of the build. This is the session that tells you whether the goal time is real."),
      S("run", "Sharpener", 45, "10 km pace",
        ["12 min warm-up", "3 × 1000 m @ 10 km pace · r 2:30", "10 min cool-down"],
        "Race week. Same pace, a third of the volume — this keeps the legs sharp without taking anything out of them."),
    ][i];

    const longRun = [70, 75, 80, 80, 0][i];

    days = [
      [LIFT("A")],
      [quality],
      [S("bike", "Easy spin", i === 4 ? 40 : 50, "Z2 · 115–135 W",
        [`${i === 4 ? 40 : 50} min steady`],
        "Maintenance only. The bike is not being developed in this block — it's being kept alive."), LIFT("B")],
      [S("swim", "Quality swim", i === 4 ? 30 : 45, "Aerobic / threshold",
        i === 4
          ? ["200 m warm-up", "6 × 50 m build", "200 m easy"]
          : ["400 m warm-up", `${8 + i * 2} × 100 m @ 1:50 · r15″`, "4 × 50 m fast", "200 m easy"],
        "Your one protected swim. Volume stays modest so it never eats into the running.")],
      [S("run", "Easy run", i === 4 ? 25 : 35, "Z2", [`${i === 4 ? 25 : 35} min easy`], "Recovery pace, no exceptions."), LIFT("C")],
      i === 4
        ? [REST("Full rest before the race. Gear laid out, route checked.")]
        : [S("bike", "Aerobic ride", 75, "Z2 · 120–145 W", ["75 min steady"], "Longest ride of the block. Keep it aerobic — it's active recovery for the legs between run sessions.")],
      i === 4
        ? [S("race", "10 km · Plateau de Saclay", 70, "Race",
            ["20 min warm-up with 4 strides", "10 km race", "10 min easy jog down"],
            "Go out at goal pace, not faster. The first kilometre being 10 seconds quick is the single most common way this race goes wrong.")]
        : [S("run", "Long run", longRun, "Z2 + strides",
            [`${longRun} min easy`, i >= 2 ? "Final 10 min at marathon effort" : "6 × 20″ strides at the end, aiming 178–182 spm"],
            "Aerobic backbone of the block. Easy enough to hold a conversation throughout.")],
    ];
    focus = ["Return to structure", "Rep length builds", "Key session week", "Peak volume", "Taper and race"][i];
    if (i === 4) flag = "10 km · 8 Nov";
  }

  /* ---------------- BREAK ---------------- */
  else if (p.key === "break") {
    days = [
      [LIFT("A")],
      [REST()],
      [S("run", "Easy run", 30, "Z1–Z2", ["30 min very easy"], "Only if the legs want it. Skipping this costs nothing."), LIFT("B")],
      [S("swim", "Easy swim", 30, "Aerobic", ["Continuous easy swimming, technique focus"], "No sets, no clock.")],
      [LIFT("C"), REST()],
      [S("bike", "Easy spin", 50, "Z1–Z2", ["50 min easy"], "Spin, don't push.")],
      [S("run", "Easy run", 40, "Z2", ["40 min easy"], "Finish the week feeling like you could do much more. That's the point.")],
    ];
    focus = "Absorb the 10 km";
  }

  /* ---------------- AEROBIC BASE ---------------- */
  else if (p.key === "base") {
    const down = i === 3 || i === 7;
    const k = down ? 0.7 : 1;
    const bikeLong = Math.round([90, 95, 100, 100, 100, 105, 110, 110][i] * k);
    const runLong = Math.round([60, 65, 70, 70, 70, 75, 80, 80][i] * k);
    const swim100s = [8, 10, 10, 8, 12, 12, 14, 10][i];

    days = [
      [LIFT("A")],
      [S("bike", "Cadence and torque", Math.round([60, 65, 70, 70, 70, 75, 75, 75][i] * k), "Z2 with neuromuscular work",
        ["15 min easy warm-up",
         "6 × 1 min high cadence (100–110 rpm) @ Z2 power · r 1 min",
         `${4 + Math.floor(i / 2)} × 3 min low cadence (55–60 rpm) @ 150–165 W · r 2 min`,
         "Remainder steady, deliberately at 88–92 rpm rather than your usual 78–84"],
        "Torque reps build the force side of cycling without raising systemic fatigue. Stay seated, keep the upper body quiet — if you're rocking, the gear is too big. Outside this set, your recorded cadence has been sitting around 78–84 rpm; most cyclists find 85–95 rpm lighter on the legs and easier to run off, so let the higher-cadence reps recalibrate what your steady pedalling feels like.")],
      [S("run", "Easy run + cadence drills", Math.round([40, 40, 45, 40, 45, 45, 45, 40][i] * k), "Z2",
        ["Steady easy running",
         "6 × 20″ quick, light-footed strides @ 178–182 spm · r 40″ walk",
         "Try running the easy portion at 172–176 spm rather than your usual — shorter, quicker steps, not a faster pace"],
        "Your cadence sits around 156–163 spm, below the 170–185 range most runners find reduces impact per stride. Don't force the target pace up to compensate — same speed, quicker turnover. A cadence alert on the Fenix set to your target range makes this far easier to hold than counting yourself."), LIFT("B")],
      [S("swim", "Quality swim", Math.round([50, 50, 55, 45, 55, 60, 60, 50][i] * k), "Aerobic",
        ["400 m warm-up",
         "8 × 50 m drill / technique",
         "4 × 100 m counting strokes per length — note the number, this is your stroke-rate baseline",
         `${swim100s} × 100 m @ 1:50–1:55 · r15″`,
         "200 m easy"],
        "Aerobic swim volume is the cheapest fitness you'll buy all winter — it costs almost nothing in leg fatigue. We don't have a swim cadence baseline for you yet, so the stroke-count set is how we get one: fewer strokes per length at the same pace generally means a longer, more efficient stroke. Once we have a few weeks of numbers we can tell whether you're actually stroking too slowly or just fine.")],
      [LIFT("C"), S("swim", "Optional easy swim", 25, "Recovery", ["Continuous easy, technique only"], "Genuinely optional. Skip it whenever the week has been heavy.")],
      [S("bike", "Long aerobic ride", bikeLong, "Z2 · 125–145 W",
        [`${bikeLong} min steady`, "Hold 85–90 rpm rather than your usual 78–84 — spin it, don't mash it", i >= 4 ? "Include 2 × 10 min at 155–165 W" : "Entirely steady"],
        "The single most valuable session of the base phase. Indoors this is long — split it with a film if that's what keeps it happening. Use the time to make the higher cadence a habit, not just something you do in the Tuesday drill set.")],
      [S("run", "Long run", runLong, "Z2",
        [`${runLong} min easy`, i === 2 || i === 5 ? "Final 12 min at steady effort" : "6 × 20″ strides at the end, aiming 178–182 spm"],
        "Build by feel. If you're forcing the pace to stay in Z2, you're not in Z2.")],
    ];
    focus = down ? "Recovery week — volume down 30%" : ["Rebuild structure", "Volume climbs", "Consistency", "Down week", "Longer rides", "Torque emphasis", "Base peak", "Down week"][i];
  }

  /* ---------------- THRESHOLD BUILD ---------------- */
  else if (p.key === "build") {
    const down = i === 3 || i === 7;
    const k = down ? 0.7 : 1;
    const bikeSets = [
      "3 × 10 min @ 165–175 W · r 5 min",
      "4 × 10 min @ 165–175 W · r 4 min",
      "3 × 15 min @ 170–180 W · r 5 min",
      "3 × 10 min @ 165–175 W · r 5 min",
      "2 × 20 min @ 170–180 W · r 6 min",
      "4 × 12 min @ 175–185 W · r 4 min",
      "2 × 25 min @ 172–182 W · r 6 min",
      "3 × 10 min @ 170–180 W · r 5 min",
    ][i];
    const swimSet = [
      "10 × 100 m @ 1:48 · r15″",
      "12 × 100 m @ 1:48 · r15″",
      "6 × 200 m @ 1:50 · r20″",
      "8 × 100 m @ 1:48 · r15″",
      "4 × 400 m @ 1:52 · r30″",
      "3 × 500 m @ 1:52 · r30″",
      "1200 m continuous @ 1:53, then 4 × 50 m fast",
      "8 × 100 m @ 1:48 · r15″",
    ][i];
    const brick = i === 2 || i === 5;

    days = [
      [LIFT("A")],
      [S("bike", "Bike threshold", Math.round([60, 65, 70, 55, 75, 70, 80, 60][i] * k), "88–97% FTP",
        ["15 min progressive warm-up", bikeSets, "10 min cool-down"],
        "This is the highest-leverage session in the whole plan. To ride 40 km in 1:20 you need to hold roughly 175 W for 80 minutes — which means an FTP nearer 210–220 W than your current 185 W. These sessions are how that happens.")],
      [S("run", "Easy run", Math.round(40 * k), "Z2", ["40 min easy", "4 × 20″ strides @ 178–182 spm"], "Strictly recovery between the two hard days."), LIFT("B")],
      [S("swim", "Swim threshold", Math.round([50, 55, 55, 45, 60, 60, 60, 50][i] * k), "CSS pace",
        ["400 m warm-up", "6 × 50 m build", swimSet, "200 m easy"],
        "The set lengths climb from 100s toward continuous 1500 across this phase. Hold the pace on the last rep — fading means the target was wrong, not that you were weak.")],
      [LIFT("C"), REST("Or 25 min easy swim if the week has been light.")],
      brick
        ? [S("brick", "Brick — bike into run", Math.round(100 * k), "Race effort",
            ["70 min bike: 20 min easy, then 2 × 20 min @ 160–170 W", "T2 as fast as you can manage", "20 min run @ 5:15–5:25/km"],
            "Rehearse the transition properly — shoes, belt, the lot. The first kilometre off the bike always feels wrong; the point of doing this is that it stops surprising you.")]
        : [S("bike", "Long ride with race blocks", Math.round([90, 95, 100, 75, 100, 105, 110, 80][i] * k), "Z2 + race power",
            [`${Math.round([90, 95, 100, 75, 100, 105, 110, 80][i] * k)} min total`, "Steady portions at 85–90 rpm", "Include 2 × 20 min @ 158–168 W", "Rest steady Z2"],
            "Race-power blocks inside an aerobic ride. This is what 40 km at goal pace will actually feel like. Cadence habit from the base phase carries over here — don't let it slide back down once the power target shows up.")],
      i % 2 === 0
        ? [S("run", "Long run", Math.round([75, 75, 80, 60, 80, 85, 85, 65][i] * k), "Z2",
            [`${Math.round([75, 75, 80, 60, 80, 85, 85, 65][i] * k)} min easy`, "Final 15 min at steady effort"],
            "Keep the long run genuinely easy — the hard running is on Sunday of alternate weeks.")]
        : [S("run", "Run threshold", Math.round(60 * k), "10 km pace",
            ["15 min warm-up", `${4 + Math.floor(i / 2)} × 1000 m @ 10 km pace · r 2:00`, "10 min cool-down"],
            "Your run fitness is already your strongest asset. This maintains it — it doesn't need to be pushed further.")],
    ];
    focus = down ? "Recovery week — volume down 30%" : brick ? "Brick week" : ["Threshold introduced", "Interval density", "Longer reps", "Down week", "20 min blocks", "Brick week", "Build peak", "Down week"][i];
  }

  /* ---------------- RACE SPECIFIC ---------------- */
  else if (p.key === "spec") {
    const down = i === 3;
    const k = down ? 0.75 : 1;
    const bikeSet = [
      "5 × 5 min @ 200–210 W · r 3 min",
      "3 × 12 min @ 175–185 W · r 4 min",
      "6 × 4 min @ 205–215 W · r 3 min",
      "3 × 8 min @ 175–185 W · r 4 min",
      "2 × 20 min @ 178–188 W · r 5 min",
      "4 × 6 min @ 200–210 W · r 3 min",
    ][i];
    const swimSet = [
      "1500 m continuous, steady — time it",
      "3 × 500 m @ race pace · r30″",
      "1500 m continuous, negative split",
      "10 × 100 m @ 1:45 · r15″",
      "1500 m continuous at race pace — time it, compare with week 25",
      "6 × 200 m @ race pace · r20″",
    ][i];

    days = [
      [LIFT("A")],
      [S("bike", "Bike — race specific", Math.round([65, 70, 70, 55, 75, 70][i] * k), "Race power / VO2",
        ["15 min warm-up", bikeSet, "10 min cool-down"],
        "Alternating VO2 work and sustained race power. The VO2 sessions raise the ceiling; the race-power sessions make 1:20 of riding feel ordinary.")],
      [S("run", "Easy run", Math.round(40 * k), "Z2", ["40 min easy", "4 × 20″ strides @ 178–182 spm"], "Protect this as an easy day — there are two hard sessions either side of it."), LIFT("B")],
      [S("swim", "Swim — race specific", Math.round([55, 55, 60, 45, 60, 55][i] * k), "Race pace",
        ["400 m warm-up", "6 × 50 m build", swimSet, "200 m easy"],
        i >= 2
          ? "Once the water is warm enough, move this session to open water: practise sighting every 6–8 strokes, and start from a standing entry rather than a push-off."
          : "Continuous 1500 is now the benchmark. Get comfortable with the distance well before race day.")],
      [LIFT("C"), REST()],
      [S("brick", "Brick — race simulation", Math.round([95, 100, 105, 75, 110, 90][i] * k), "Race effort",
        [`${Math.round([70, 75, 75, 55, 80, 65][i] * k)} min bike: 15 min easy then race power 160–170 W`,
         "T2 rehearsed properly",
         `${Math.round([20, 25, 25, 15, 30, 20][i] * k)} min run @ 4:55–5:10/km`],
        "The most race-specific session you'll do. By the last of these, running off the bike should feel unremarkable.")],
      [S("run", "Long run or race pace", Math.round([75, 70, 80, 55, 80, 70][i] * k), "Z2 / race pace",
        i % 2 === 0
          ? ["Easy long run", "Final 20 min at 5:10/km"]
          : ["15 min warm-up", "5 × 1200 m @ 4:50/km · r 2:00", "10 min cool-down"],
        "Race-pace running on already-tired legs. This is the specific adaptation that makes the last 3 km of the 10 km hold together.")],
    ];
    focus = down ? "Recovery week — volume down 25%" : ["1500 m benchmark", "Race power blocks", "Open water starts", "Down week", "Peak specific week", "Sharpening"][i];
  }

  /* ---------------- TAPER ---------------- */
  else {
    if (i === 0) {
      days = [
        [LIFT("A")],
        [S("bike", "Short race-power blocks", 45, "Race power",
          ["15 min warm-up", "3 × 8 min @ 165–175 W · r 4 min", "10 min cool-down"],
          "Enough to keep the feel of race power, far too little to accumulate fatigue.")],
        [S("run", "Easy run", 30, "Z2", ["30 min easy", "4 × 20″ strides @ 178–182 spm"], "Short and easy."), LIFT("B")],
        [S("swim", "Race-pace touch", 35, "Race pace",
          ["300 m warm-up", "6 × 100 m @ race pace · r20″", "4 × 50 m fast", "200 m easy"],
          "Sharp, short, finished feeling good.")],
        [LIFT("C"), REST()],
        [S("brick", "Short brick", 60, "Race effort",
          ["45 min bike: 15 min easy, 20 min @ race power, 10 min easy", "T2", "15 min run @ race pace"],
          "Final full rehearsal. Everything you'll wear and eat on race day gets tested here.")],
        [S("run", "Easy run", 50, "Z2", ["50 min easy"], "Last longer run. Purely aerobic.")],
      ];
      focus = "Volume down 40%, intensity kept";
    } else {
      days = [
        [S("rest", "Rest", 0, "—", [], "Race week begins. Sleep is the priority from here.")],
        [S("bike", "Openers", 30, "Short and sharp",
          ["15 min easy", "3 × 3 min @ race power · r 3 min", "10 min easy"],
          "Wakes the legs up without touching your reserves.")],
        [S("run", "Easy run + strides", 25, "Z2", ["20 min easy", "4 × 20″ strides @ 178–182 spm"], "Last run before the race.")],
        [S("swim", "Feel for the water", 25, "Easy",
          ["200 m easy", "6 × 50 m building to race pace", "100 m easy"],
          "Short. This is about touch, not fitness.")],
        [REST("Travel, registration, gear check. Nothing new — no new food, no new kit.")],
        [S("brick", "Activation", 30, "Very light",
          ["15 min easy bike with 3 × 1 min at race power", "10 min easy jog with 3 strides"],
          "Ten minutes of this beats an hour of worrying.")],
        [S("race", "Olympic distance triathlon", 180, "Race",
          ["Swim 1.5 km — target 28:00 @ 1:52/100m",
           "T1 — 3:00",
           "Bike 40 km — target 1:20:00 @ 165–178 W, HR 155–170 (~30 km/h)",
           "T2 — 2:00",
           "Run 10 km — target 48:20 @ 4:50/km"],
          "Recalibrated after the September sprint result: your swim had a lot in reserve (HR only reached 147), so 1:52/100m over 1500 m is very achievable. The run pace is deliberately well short of the 4:25/km you held for 5 km off a shorter bike — that was a near-max effort (HR 202) that can't be sustained for twice the distance. These splits total 2:41 — the buffer to three hours is there on purpose.")],
      ];
      focus = "Race week";
      flag = "Olympic distance · 2 May";
    }
  }

  if (FTP_TEST_WEEKS[w]) {
    /* Weeks 11, 12, 17: test on Saturday. Other test weeks stay on Tuesday. */
    const testDay = FTP_SATURDAY.includes(w) ? 5 : 1;
    days[testDay] = [FTP_TEST(FTP_TEST_WEEKS[w])];
    flag = "FTP test";
  }

  if (BIKE_FOCUS_WEEKS[w]) {
    days[2] = [S("bike", "Bike VO2/threshold", 55, "92–105% FTP",
      ["15 min warm-up", "5 × 5 min @ 195–212 W · r 3 min", "10 min cool-down"],
      `This replaces the week's easy run. ${BIKE_FOCUS_WEEKS[w]} Your running fitness is already the strongest of the three disciplines and can afford a quiet week; the bike is the one with real ground to make up.`)];
    days[4] = [LIFT("C"), S("bike", "Extra endurance touch", 30, "Z1–Z2 · 90–110 W",
      ["30 min very easy spin"],
      "A short additional bike touch rather than the usual optional swim — frequency matters here as much as any single hard session.")];
    focus = "Bike focus — three bike sessions this week, running at maintenance only";
    flag = "Bike focus";
  }

  if (w === 3) {
    days[0] = [LIFT("A"), S("run", "Long run", 70, "Z2",
      ["70 min easy", "6 × 20″ strides at the end, aiming 178–182 spm"],
      "Moved from Sunday — you're away this weekend, so the aerobic backbone of the week comes first instead of last.")];
    days[4] = [S("bike", "Aerobic ride", 75, "Z2 · 120–145 W", ["75 min steady"],
      "Moved from Saturday for the same reason. Still meant to be easy relative to Tuesday's threshold session — don't let it creep up just because it's now a weekday session."), LIFT("C")];
    days[5] = [REST("Away this weekend — nothing scheduled. If you get a window and want to move, a short easy spin or jog is fine, but nothing is owed.")];
    days[6] = [REST("Away this weekend — nothing scheduled.")];
    focus = "Packed into the week — long run Monday, long ride Friday, free weekend";
  }

  /* Week 6 (26 Oct - 1 Nov), re-planned: the 3 x 2000 moved to Fri 23 Oct, so the last hard run is Wed 28 Oct */
  if (w === 6) {
    days[1] = [S("bike", "Easy spin", 45, "Z2 · 115–135 W · cap HR 125",
      ["45 min steady on the trainer"],
      "Maintenance only. Keep it easy so Wednesday's session starts fresh.")];
    days[2] = [S("run", "3 × 3000 m", 70, "10 km pace + 0–4″/km",
      ["20 min warm-up with 4 strides",
       "3 × 3000 m @ 4:20–4:24/km · r 3:00 jog",
       "10 min cool-down",
       "Cap: no rep faster than 4:20/km. Take manual laps on the reps only, since the watch's auto laps swallow the recovery jogs.",
       "Stop rule: if rep 1 averages above 188 bpm, drop to 2 × 3000 m."],
      "Purpose: rehearse goal pace for 9 km in total, not a fitness test. Expect HR of roughly 182–187 at 4:22."), LIFT("B")];
    days[4] = [S("run", "Easy run", 30, "Z2 · cap HR 150", ["30 min easy, about 5:50–6:15/km", "4 × 20″ strides @ 178–182 spm"],
      "Easy means HR 150 or below. If the pace looks slow, that is correct."), LIFT("C")];
    days[5] = [S("bike", "Aerobic ride", 60, "Z2 · 115–135 W · cap HR 125", ["60 min steady on the trainer, no longer"],
      "Capped at 60 min so the legs arrive fresh next week.")];
    days[6] = [S("run", "Easy long run", 60, "Z2 · cap HR 150",
      ["60 min easy", "6 × 20″ strides at the end @ 178–182 spm"],
      "Replaces the 80-min run with a marathon-effort finish. Seven days before the race, easy volume only.")];
    focus = "Last hard session Wed 28 Oct, then the taper begins";
    flag = "3 × 3000 · last hard run";
  }

  /* Week 7 (2 – 8 Nov), race week: sharpener moved to Wed 4 Nov as 4 x 1000 @ 4:15; no lifts after Monday */
  if (w === 7) {
    days[1] = [S("swim", "Quality swim", 40, "Easy-steady · 1:48–1:52/100 m",
      ["300 m easy", "4 × 50 m drill", "8 × 100 m @ 1:48–1:52 · r 15″, never faster than 1:46", "200 m easy", "Log strokes per length for the stroke-count baseline"],
      "Purpose: the quality swim missed last week (pool closed). Keep it smooth; it should not tire you."),
      S("bike", "Easy spin", 40, "Z2 · 135 W max · cap HR 125", ["40 min steady on the trainer", "Hold 135 W or less"],
      "Purpose: keep the legs turning before Wednesday.")];
    days[2] = [S("run", "Sharpener", 50, "4:15/km · floor 4:12",
      ["15 min warm-up at HR 150 or lower, then 4 strides",
       "4 × 1000 m @ 4:15/km · r 2:30–3:00 jog",
       "10 min cool-down (do the full 10)",
       "Cap: no rep faster than 4:12. Hold back the first 200 m of each rep.",
       "Stop rule: if rep 1 averages above 186 bpm, stop after rep 3. If the 7-day HRV average is below 80 that morning, do 3 reps."],
      "Purpose: keep the legs sharp four days out, not to prove anything. Expect HR of 178–184.")];
    days[3] = [REST("Full rest. No bike needed, and no lifting.")];
    days[4] = [S("swim", "Easy swim", 35, "Aerobic · 1:48–1:52/100 m, never faster than 1:46",
      ["300 m easy", "4 × 50 m drill", "6 × 100 m @ 1:48–1:52 · r 20″", "200 m easy", "About 1.5 km in total"],
      "Purpose: keep the feel of the water, and the quality swim missed on Tuesday. Nothing here should tire you.")];
    days[5] = [S("run", "Shakeout run", 20, "Z2 · cap HR 150",
      ["20 min easy, slower than 5:50/km (about 3.3 km)", "4 × 20″ strides at 4:15–4:20/km pace, not faster", "Stop at 20 min"],
      "Purpose: loosen the legs before the race. Stop at 20 min even if you feel great.")];
  }

  if (TENK2[w]) {
    const [d, sess] = TENK2[w];
    days[d] = d === 2 ? [sess, LIFT("B")] : [sess];
    focus = `${focus} · 10 km run quality`;
  }

  /* ---------- Revised 9 Dec: weeks 12–19 toward the 10 km, ski holiday 16 Dec – 3 Jan ---------- */
  const EASY = (dur, note) => S("run", "Easy run", dur, "Z2 · cap HR 150",
    [`${dur} min easy, HR 150 or lower`, "4 × 20″ strides @ 178–182 spm"],
    note || "Easy means HR 150 or lower, even if the pace looks slow. On 6 Dec several km went to 5:31–5:33 at HR 156–171; that's steady, not easy.");
  const LONG = (dur, extra, note) => S("run", "Long run", dur, "Z2 · cap HR 150",
    [`${dur} min easy, HR 150 or lower`, extra || "6 × 20″ strides at the end @ 178–182 spm"],
    note || "The aerobic backbone of the 10 km build. Running volume is the biggest lever you have left for sub-40.");
  const SKIDAY = (txt) => S("ski", "Ski", 0, "Free",
    ["Ski as you like"], txt || "Skiing counts as training load, especially for the quads. If tomorrow is a key run, finish early and skip the last hard runs.");

  if (w === 12) {
    /* Revised 14 Dec: the weekend went to skiing in Tignes–Val d'Isère; the easy run, FTP test and long run were not done. */
    days[4] = [REST("Not done: no activity recorded. (The easy run and Lift C planned here were skipped.)")];
    days[5] = [SKIDAY("Done: Tignes–Val d'Isère, 6.5 h, 97 km, 10,800 m of descent, load 26. The FTP test moves to week 17 Saturday, so the first bike threshold numbers come after the holiday.")];
    days[6] = [SKIDAY("Done: Tignes–Val d'Isère, 4.9 h, 72 km, 7,550 m of descent, very light load (avg HR 79). The 60 min long run was not done.")];
    focus = "Down week · 400s Wednesday · ski weekend (FTP test moved to week 17)";
  }

  if (HOLIDAY_FROM[w] !== undefined) {
    const holiday = {
      /* Revised 14 Dec: Mon–Tue are too busy for a real session; training restarts Wednesday.
         The 5 × 1000 moves from Tuesday to Thursday, after one easy run to reopen the legs (last run: 8 × 400 on 9 Dec). */
      13: [
        [REST("Busy day: no session. 10 min of mobility (hips, calves, ankles) if you can fit it in.")],
        [S("run", "Optional easy run", 30, "Z2 · cap HR 150", ["30 min easy, HR 150 or lower", "No strides, no watch-staring"],
          "Only if 30 min turns up for free. Otherwise rest: two days off after the ski weekend costs nothing.")],
        [EASY(40, "Training restarts. Travel day: run before you leave or when you arrive. At altitude, run by HR (150 or lower), not by pace."), SKIDAY("Travel / first ski day, if any.")],
        [RUN_Q("Race-pace rehearsal (moved from Tuesday)", "5 × 1000 m @ 4:02–4:05/km · r 90″", "3:58",
          `Purpose: the first time the reps sit close to goal pace. Controlled, not heroic. Expect HR 182–187. ${ALT} ${SKI}`, 60),
          SKIDAY("Ski after the run, not before. Keep it to a half day.")],
        [SKIDAY()],
        [SKIDAY(), S("run", "Easy run", 30, "Z2 · cap HR 150", ["30 min easy", "4 × 20″ strides"], "No longer optional: you've only run twice in 12 days. Skip it only if the 7-day HRV average is below 78 or your legs are sore from skiing.")],
        [LONG(70, null, "Make it a light ski day, or run first and ski after."), SKIDAY("Light ski day after the long run, if any.")],
      ],
      14: [
        [SKIDAY()],
        [TENK2[14][1], SKIDAY("Light afternoon on the slopes at most.")],
        [SKIDAY()],
        [EASY(40), SKIDAY()],
        [S("rest", "Rest", 0, "—", [], "Christmas. Ski if you want; no run.")],
        [SKIDAY(), S("run", "Optional easy run", 35, "Z2 · cap HR 150", ["35 min easy", "4 × 20″ strides"], "Skip it if HRV is below 80 or your legs are sore from skiing.")],
        [LONG(80, "Final 10 min at steady effort (about 4:30/km, or by feel at altitude)"), SKIDAY("Light ski day, if any.")],
      ],
      15: [
        [SKIDAY()],
        [TENK2[15][1], SKIDAY("Light afternoon on the slopes at most.")],
        [SKIDAY()],
        [EASY(40), SKIDAY()],
        [S("rest", "Rest", 0, "—", [], "New Year's Day. Ski if you want; no run.")],
        [S("run", "Easy run (travel day)", 30, "Z2 · cap HR 150", ["30 min easy"], "Skip it if travel gets in the way.")],
        [LONG(80, "Final 12 min at steady effort (4:20–4:30/km)", "Back home: flat roads, the steady finish can sit at true pace.")],
      ],
    }[w];
    for (let d = HOLIDAY_FROM[w]; d < 7; d++) days[d] = holiday[d];
    focus = w === 13 ? "Busy Mon–Tue, restart Wednesday · race-pace 1000s Thursday · ski holiday · running only"
                     : "Ski holiday · running and skiing only";
    flag = "Ski holiday";
  }

  if (w === 16) {
    days[1] = [S("bike", "Easy spin (back on the bike)", 50, "Z2 · 120–140 W · cadence 88–92",
      ["50 min steady on the trainer"], "First ride after three weeks off the bike. Easy, no efforts.")];
    days[4] = [LIFT("C"), EASY(30)];
    days[6] = [LONG(60)];
    focus = "Down week · back on the bike and in the pool";
  }

  if (w >= 17 && w <= 19) {
    /* During the last three weeks before the 10 km, Tuesday's ride stays aerobic so Wednesday's key run starts fresh. */
    days[1] = [S("bike", "Aerobic ride + cadence", 60, "Z2 · 125–145 W · cap HR 135",
      ["15 min easy", "6 × 1 min high cadence (100–110 rpm) · r 1 min", "Remainder steady at 88–92 rpm"],
      "Held at Z2 until the 10 km: the key run is tomorrow. Bike threshold work comes back in week 21–22.")];
    days[4] = [LIFT("C"), EASY(30)];
    days[6] = [LONG([75, 75, 60][w - 17], w === 19 ? "4 × 20″ strides at 4:00/km pace" : "Final 10 min at steady effort")];
    if (w === 19) {
      days[5] = [S("bike", "Aerobic ride", 75, "Z2 · 125–145 W", ["75 min steady, no race blocks"],
        "The brick planned here moves out: a week before the 10 km, the legs need to stay fresh.")];
      focus = "Last week before the 10 km · volume down, goal-pace touch Wednesday";
    } else {
      focus = w === 17 ? "Goal-pace 2000s Wednesday · FTP test Saturday" : "Big session Wednesday: 3 × 3000 at goal pace";
    }
  }

  /* Race week: 10 km on Sun 7 Feb 2027 */
  if (w === 20) {
    days[1] = [S("bike", "Easy spin", 40, "Z2 · 135 W max · cap HR 125", ["40 min steady on the trainer"], "Purpose: keep the legs turning. Not a fitness session.")];
    days[2] = [RUN_Q("Sharpener", "5 × 400 m @ 3:50/km (92″ per lap) · r 75″", "3:45",
      "Purpose: stay sharp four days out, nothing more. About 2 km of quality in total.", 45)];
    days[4] = [S("run", "Shakeout run", 20, "Z2 · cap HR 150",
      ["20 min easy, slower than 5:50/km", "4 × 20″ strides @ 4:00–4:05/km pace, not faster", "Stop at 20 min"],
      "Purpose: loosen the legs. Stop at 20 min even if you feel great.")];
    days[5] = [REST("Full rest before the race.")];
    days[6] = [S("run", "10 km race — Champs-Élysées", 60, "Goal: under 40:00 (4:00/km)",
      ["12 min warm-up, slower than 5:45/km, then 4 strides",
       "Km 1: 4:03–4:05, never faster than 4:00",
       "Km 2–7: 4:00–4:02",
       "At 5 km: if HR is 190 or lower and you are in control, go to 3:57–4:00 from km 7. If HR is above 192, hold 4:02",
       "Set the watch to lap pace and HR, not instant pace"],
      "Purpose: race it. Under 40:00 is a stretch, not a requirement: a 40:30 would still be a clear step up from November. Use this result to recalibrate every run pace in the plan.")];
    focus = "Race week";
    flag = "10 km · 7 Feb";
  }

  /* Week after the 10 km: recover first */
  if (w === 21) {
    days[1] = [S("bike", "Easy spin", 45, "Z2 · 135 W max · cap HR 125", ["45 min steady on the trainer"], "Recovering from the 10 km. No threshold work this week.")];
    days[6] = [S("run", "Easy long run", 60, "Z2 · cap HR 150", ["60 min easy, HR 150 or lower"], "Recovery from the 10 km. Easy only.")];
  }

  const hours = days.flat().reduce((a, s) => a + s.dur, 0);
  const sbr = days.flat().filter((s) => s.sport !== "lift").reduce((a, s) => a + s.dur, 0);
  return { num: w, phase: p, focus, flag, days, hours, sbr };
}

const WEEKS = Array.from({ length: 32 }, (_, n) => buildWeek(n + 1));

/* ------------------------------------------------------------------ */
/*  UI                                                                 */
/* ------------------------------------------------------------------ */

export default function TriPlan() {
  const [sel, setSel] = useState(1);
  const [open, setOpen] = useState(null);
  const [showMethod, setShowMethod] = useState(false);

  const week = WEEKS[sel - 1];
  const maxH = useMemo(() => Math.max(...WEEKS.map((w) => w.sbr)), []);

  const dominant = (w) => {
    const t = {};
    w.days.flat().forEach((s) => {
      if (s.sport === "lift" || s.sport === "rest") return;
      t[s.sport] = (t[s.sport] || 0) + s.dur;
    });
    const best = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : "rest";
  };

  const hm = (m) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;

  return (
    <div className="tp">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800&family=IBM+Plex+Sans:wght@400;500;600&display=swap');

        .tp {
          --ink:#16232E; --ink2:#41535F; --ink3:#77878F;
          --paper:#FBFAF8; --panel:#FFFFFF; --line:#DFE4E7; --wash:#EFF2F4;
          background:var(--wash); color:var(--ink);
          font-family:'IBM Plex Sans',system-ui,sans-serif;
          padding:24px 20px 60px; min-height:100%;
          -webkit-font-smoothing:antialiased;
        }
        .tp *{box-sizing:border-box;}
        .wrap{max-width:1080px;margin:0 auto;}

        .masthead{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:6px;}
        .title{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;
               font-size:clamp(28px,4.4vw,46px);line-height:0.98;letter-spacing:-0.025em;margin:0;}
        .sub{color:var(--ink2);font-size:14px;line-height:1.55;max-width:56ch;margin:10px 0 0;}
        .goalstrip{display:flex;gap:22px;flex-wrap:wrap;margin:18px 0 26px;padding:14px 0;
                   border-top:1px solid var(--line);border-bottom:1px solid var(--line);}
        .goal b{display:block;font-family:'Bricolage Grotesque',sans-serif;font-weight:700;
                font-size:20px;letter-spacing:-0.01em;}
        .goal span{font-size:12.5px;color:var(--ink3);}

        .seasonhead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:8px;}
        .seasonhead h2{font-family:'Bricolage Grotesque',sans-serif;font-weight:600;font-size:15px;margin:0;}
        .seasonhead p{margin:0;font-size:12.5px;color:var(--ink3);}

        .chart{display:flex;align-items:flex-end;gap:3px;height:132px;
               background:var(--panel);border:1px solid var(--line);border-radius:3px;
               padding:14px 12px 0;overflow-x:auto;}
        .bar{flex:1 1 0;min-width:14px;display:flex;flex-direction:column;justify-content:flex-end;
             align-items:center;height:100%;background:none;border:0;padding:0 0 22px;cursor:pointer;
             position:relative;font-family:inherit;}
        .bar i{display:block;width:100%;border-radius:2px 2px 0 0;transition:opacity .15s;opacity:.5;}
        .bar:hover i{opacity:.85;}
        .bar.on i{opacity:1;}
        .bar em{position:absolute;bottom:6px;font-style:normal;font-size:9.5px;color:var(--ink3);}
        .bar.on em{color:var(--ink);font-weight:600;}
        .bar u{position:absolute;top:0;font-size:10px;text-decoration:none;}
        .bar:focus-visible{outline:2px solid var(--ink);outline-offset:2px;}

        .phasebar{display:flex;gap:3px;margin-top:3px;}
        .ph{border:0;padding:6px 8px;font-family:'Bricolage Grotesque',sans-serif;font-weight:600;
            font-size:11px;color:var(--ink2);background:var(--panel);border:1px solid var(--line);
            border-radius:3px;cursor:pointer;text-align:left;overflow:hidden;white-space:nowrap;
            text-overflow:ellipsis;}
        .ph.on{background:var(--ink);color:#fff;border-color:var(--ink);}

        .cols{display:grid;grid-template-columns:1fr;gap:20px;margin-top:28px;}
        @media(min-width:840px){.cols{grid-template-columns:270px 1fr;}}

        .side{background:var(--panel);border:1px solid var(--line);border-radius:3px;padding:18px;
              align-self:start;}
        .wknum{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:40px;
               line-height:1;letter-spacing:-0.03em;margin:0;}
        .wkdate{font-size:12.5px;color:var(--ink3);margin:4px 0 14px;}
        .pname{font-family:'Bricolage Grotesque',sans-serif;font-weight:600;font-size:14px;margin:0 0 6px;}
        .pidea{font-size:13px;line-height:1.6;color:var(--ink2);margin:0 0 16px;}
        .metrics{border-top:1px solid var(--line);padding-top:12px;display:flex;gap:18px;}
        .metrics div span{display:block;font-size:11.5px;color:var(--ink3);}
        .metrics div b{font-family:'Bricolage Grotesque',sans-serif;font-size:17px;font-weight:700;}
        .flag{margin-top:14px;padding:8px 10px;background:var(--ink);color:#fff;border-radius:3px;
              font-size:12px;font-weight:600;}

        .focus{font-size:13px;color:var(--ink2);margin:0 0 12px;}
        .day{background:var(--panel);border:1px solid var(--line);border-radius:3px;margin-bottom:6px;
             overflow:hidden;}
        .dayhead{display:flex;align-items:center;gap:12px;padding:11px 14px;}
        .dname{font-family:'Bricolage Grotesque',sans-serif;font-weight:700;font-size:13px;width:34px;}
        .ddate{font-size:11.5px;color:var(--ink3);width:52px;}
        .chips{display:flex;flex-wrap:wrap;gap:6px;flex:1;}
        .chip{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);
              border-radius:2px;padding:5px 9px;background:none;cursor:pointer;font-family:inherit;
              font-size:12.5px;color:var(--ink);text-align:left;transition:background .12s;}
        .chip:hover{background:var(--wash);}
        .chip:focus-visible{outline:2px solid var(--ink);outline-offset:1px;}
        .dot{width:7px;height:7px;border-radius:50%;flex:none;}
        .chip small{color:var(--ink3);font-size:11.5px;}
        .chip.on{background:var(--wash);border-color:var(--ink3);}

        .detail{border-top:1px solid var(--line);padding:14px 14px 16px;background:var(--paper);}
        .dt{font-family:'Bricolage Grotesque',sans-serif;font-weight:700;font-size:15px;margin:0 0 2px;}
        .dmeta{font-size:12px;color:var(--ink3);margin:0 0 12px;}
        .blocks{margin:0 0 12px;padding:0;list-style:none;}
        .blocks li{font-size:13.5px;line-height:1.5;padding:5px 0 5px 16px;border-left:2px solid var(--line);
                   margin-bottom:2px;}
        .note{font-size:13px;line-height:1.65;color:var(--ink2);margin:0;padding-top:10px;
              border-top:1px solid var(--line);}

        .methodbtn{margin-top:26px;background:none;border:1px solid var(--line);border-radius:3px;
                   padding:10px 14px;font-family:'Bricolage Grotesque',sans-serif;font-weight:600;
                   font-size:13px;cursor:pointer;color:var(--ink);}
        .methodbtn:hover{background:var(--panel);}
        .method{margin-top:10px;background:var(--panel);border:1px solid var(--line);border-radius:3px;
                padding:20px;}
        .method h3{font-family:'Bricolage Grotesque',sans-serif;font-size:14px;margin:0 0 4px;}
        .method p{font-size:13.5px;line-height:1.65;color:var(--ink2);margin:0 0 16px;max-width:72ch;}
        .method p:last-child{margin-bottom:0;}

        @media (prefers-reduced-motion:reduce){.tp *{transition:none!important;}}
      `}</style>

      <div className="wrap">
        <div className="masthead">
          <div>
            <h1 className="title">Thirty-two weeks<br />to Olympic distance</h1>
            <p className="sub">
              A season built backwards from a 3-hour finish, on six hours a week, with the
              Plateau de Saclay 10 km folded in as a real objective rather than an interruption.
            </p>
          </div>
        </div>

        <div className="goalstrip">
          <div className="goal"><b>2:41</b><span>Target splits total</span></div>
          <div className="goal"><b>6h</b><span>Swim / bike / run per week</span></div>
          <div className="goal"><b>3 × 20′</b><span>Strength slots, unprescribed</span></div>
          <div className="goal"><b>210 W</b><span>FTP needed, from 185 W today</span></div>
          <div className="goal"><b>4:50/km</b><span>Run pace needed off the bike. Fresh 10 km on 8 Nov: chip time 40:57 (the watch read 9.8 km at 4:11/km)</span></div>
        </div>

        <div className="seasonhead">
          <h2>The season at a glance</h2>
          <p>Bar height is weekly swim/bike/run time · colour is the dominant discipline</p>
        </div>

        <div className="chart">
          {WEEKS.map((w) => {
            const c = SPORT[dominant(w)].color;
            return (
              <button
                key={w.num}
                className={`bar${sel === w.num ? " on" : ""}`}
                onClick={() => { setSel(w.num); setOpen(null); }}
                title={`Week ${w.num} — ${hm(w.sbr)} — ${w.phase.name}`}
                aria-label={`Week ${w.num}, ${w.phase.name}`}
              >
                {w.flag && <u>▲</u>}
                <i style={{ height: `${(w.sbr / maxH) * 74}%`, background: c }} />
                <em>{w.num}</em>
              </button>
            );
          })}
        </div>

        <div className="phasebar">
          {PHASES.map((p) => (
            <button
              key={p.key}
              className={`ph${week.phase.key === p.key ? " on" : ""}`}
              style={{ flexGrow: p.to - p.from + 1 }}
              onClick={() => { setSel(p.from); setOpen(null); }}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className="cols">
          <aside className="side">
            <p className="wknum">{String(week.num).padStart(2, "0")}</p>
            <p className="wkdate">
              {fmt(weekStart(week.num))} – {fmt(dayDate(week.num, 6))}
            </p>
            <p className="pname">{week.phase.name}</p>
            <p className="pidea">{week.phase.idea}</p>
            <div className="metrics">
              <div><span>Swim/bike/run</span><b>{hm(week.sbr)}</b></div>
              <div><span>With strength</span><b>{hm(week.hours)}</b></div>
            </div>
            {week.flag && <div className="flag">{week.flag}</div>}
          </aside>

          <main>
            <p className="focus">{week.focus}</p>
            {week.days.map((sessions, di) => {
              const d = dayDate(week.num, di);
              return (
                <div className="day" key={di}>
                  <div className="dayhead">
                    <span className="dname">{DAYS[di]}</span>
                    <span className="ddate">{fmt(d)}</span>
                    <div className="chips">
                      {sessions.map((s, si) => {
                        const id = `${di}-${si}`;
                        const sp = SPORT[s.sport];
                        return (
                          <button
                            key={si}
                            className={`chip${open === id ? " on" : ""}`}
                            onClick={() => setOpen(open === id ? null : id)}
                            aria-expanded={open === id}
                          >
                            <span className="dot" style={{ background: sp.color }} />
                            {s.title}
                            {s.dur > 0 && <small>{s.dur}′</small>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {sessions.map((s, si) => {
                    const id = `${di}-${si}`;
                    if (open !== id) return null;
                    return (
                      <div className="detail" key={si}>
                        <p className="dt">{s.title}</p>
                        <p className="dmeta">
                          {SPORT[s.sport].label} · {fmtLong(d)}
                          {s.dur > 0 && ` · ${s.dur} min`} · {s.intensity}
                        </p>
                        {s.blocks.length > 0 && (
                          <ul className="blocks">
                            {s.blocks.map((b, bi) => <li key={bi}>{b}</li>)}
                          </ul>
                        )}
                        {s.note && <p className="note">{s.note}</p>}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            <button className="methodbtn" onClick={() => setShowMethod(!showMethod)}>
              {showMethod ? "Hide the reasoning" : "Why the plan is shaped this way"}
            </button>

            {showMethod && (
              <div className="method">
                <h3>Aerobic base first, intensity layered on top</h3>
                <p>
                  Dan Lorang's repeated message to amateurs is that structure matters more than
                  volume, and that the aerobic system gets built first and protected. His athletes
                  train 25–30 hours a week; the principles — mostly easy, targeted threshold, long
                  aerobic work, ruthless recovery — scale down to six. That's why weeks 9–16 look
                  almost boring, and why the threshold work only really starts in January.
                </p>

                <h3>Roughly 80% easy, and nothing in the grey zone</h3>
                <p>
                  The polarised model that Dan Plews and Stephen Seiler have documented keeps the
                  easy work genuinely easy and the hard work genuinely hard, avoiding the moderate
                  middle where most age-groupers live. At six hours a week the split can't be
                  applied dogmatically, so this plan is pyramidal rather than strictly polarised —
                  two quality sessions plus the protected swim — but the rule that easy days stay
                  easy is absolute.
                </p>

                <h3>Threshold volume, dosed carefully</h3>
                <p>
                  The Norwegian approach behind Blummenfelt and Iden accumulates large amounts of
                  threshold work by keeping every effort precisely controlled rather than run by
                  feel. Without a lactate meter you can't replicate it literally, but you can take
                  the principle: the threshold sessions here are prescribed in watts and pace with
                  conservative targets, because a threshold session done 10 W too hard costs you
                  the next session as well.
                </p>

                <h3>Olympic distance is raced near threshold</h3>
                <p>
                  Age-group athletes in this event hold around 90% of maximum heart rate across all
                  three legs, and the faster runners are the ones spending more time above their
                  anaerobic threshold on the run. That's the argument for the bike threshold block
                  being the centre of the plan, and for the bricks in March and April putting
                  race-pace running on legs that are already tired.
                </p>

                <h3>Your 10 km is an objective, not an obstacle</h3>
                <p>
                  Weeks 3–7 shift the balance toward running and drop the bike and swim to
                  maintenance, so the running load rises while the weekly hours don't. Week 7 is a
                  genuine taper, week 8 is a genuine break, and the triathlon build starts from a
                  rested athlete in week 9.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
