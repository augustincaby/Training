#!/usr/bin/env python3
"""Sync Garmin Connect activities (.fit + JSON) and recovery metrics into training-log.html."""

from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

from garmin_personal_api import (
    GarminPersonalApiClient,
    GarminPersonalApiError,
    PersonalApiAuthenticator,
    resolve_api_key,
)

REPO_DIR = Path(__file__).resolve().parent
HTML_PATH = REPO_DIR / "training-log.html"
ACTIVITIES_JSON_PATH = REPO_DIR / "garmin-activities.json"
ACTIVITIES_DIR = REPO_DIR / "activities"

RAW_RE = re.compile(r"(const RAW=\[\n)(.*?)(\n\];)", re.DOTALL)
ASOF_RE = re.compile(r'const ASOF="[^"]*";')

SPORT_MAP = {
    "running": "run",
    "trail_running": "run",
    "treadmill_running": "run",
    "track_running": "run",
    "virtual_run": "run",
    "cycling": "bike",
    "road_biking": "bike",
    "indoor_cycling": "bike",
    "virtual_ride": "bike",
    "mountain_biking": "bike",
    "gravel_cycling": "bike",
    "swimming": "swim",
    "lap_swimming": "swim",
    "open_water_swimming": "swim",
    "hiking": "hike",
    "walking": "hike",
}


def parse_raw_rows(html: str) -> list[list[Any]]:
    match = RAW_RE.search(html)
    if not match:
        raise ValueError("Could not find `const RAW=[...]` in training-log.html")
    body = match.group(2).strip()
    if not body:
        return []
    return json.loads(f"[{body}]")


def format_raw_rows(rows: list[list[Any]]) -> str:
    return ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows)


def format_asof(now: dt.datetime) -> str:
    hour = now.hour
    if hour < 12:
        part = "morning"
    elif hour < 17:
        part = "afternoon"
    else:
        part = "evening"
    return f"{now.day} {now.strftime('%b %Y')}, {part}"


def map_sport(activity: dict[str, Any]) -> str | None:
    atype = activity.get("activityType") or {}
    if isinstance(atype, dict):
        type_key = (atype.get("typeKey") or "").lower()
        parent_id = atype.get("parentTypeId")
    else:
        type_key = str(atype).lower()
        parent_id = None

    if type_key in SPORT_MAP:
        return SPORT_MAP[type_key]
    if "run" in type_key:
        return "run"
    if "cycl" in type_key or "bik" in type_key or "ride" in type_key:
        return "bike"
    if "swim" in type_key:
        return "swim"
    if "hik" in type_key:
        return "hike"
    if parent_id == 1:
        return "run"
    if parent_id == 2:
        return "bike"
    if parent_id == 26:
        return "swim"
    return None


def fetch_activity_list(
    client: GarminPersonalApiClient, start_date: str, end_date: str
) -> list[dict[str, Any]]:
    activities: list[dict[str, Any]] = []
    start = 0
    limit = 100
    while True:
        batch = client.search_activities(
            start=start, limit=limit, start_date=start_date, end_date=end_date
        )
        if not batch:
            break
        items = batch if isinstance(batch, list) else batch.get("activities", [])
        if not items:
            break
        activities.extend(items)
        if len(items) < limit:
            break
        start += limit
    return activities


def aggregate_activities_by_date(
    items: list[dict[str, Any]],
) -> dict[str, dict[str, list[float]]]:
    by_date: dict[str, dict[str, list[float]]] = {}
    for act in items:
        sport = map_sport(act)
        if not sport:
            continue
        local_start = act.get("startTimeLocal") or act.get("beginTimestamp") or ""
        date_str = str(local_start)[:10]
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
            continue
        km = (act.get("distance") or 0.0) / 1000.0
        minutes = (act.get("duration") or act.get("elapsedDuration") or 0.0) / 60.0
        load = act.get("activityTrainingLoad") or 0.0
        day_sports = by_date.setdefault(date_str, {})
        prev = day_sports.get(sport, [0.0, 0.0, 0.0])
        day_sports[sport] = [
            round(prev[0] + km, 2),
            round(prev[1] + minutes, 1),
            round(prev[2] + load, 1),
        ]
    return by_date


def sync_activity_files(
    client: GarminPersonalApiClient, items: list[dict[str, Any]]
) -> tuple[int, int]:
    """Save detailed activity JSON to garmin-activities.json and .fit files to activities/."""
    ACTIVITIES_DIR.mkdir(parents=True, exist_ok=True)
    existing_store: dict[str, Any] = {}
    if ACTIVITIES_JSON_PATH.exists():
        try:
            loaded = json.loads(ACTIVITIES_JSON_PATH.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                existing_store = loaded
        except json.JSONDecodeError:
            existing_store = {}

    new_json = 0
    new_fits = 0

    for act in items:
        act_id = act.get("activityId")
        if not act_id:
            continue
        act_key = str(act_id)

        if act_key not in existing_store:
            detail: dict[str, Any] | None = None
            try:
                detail = client.get_activity(int(act_id))
            except GarminPersonalApiError as exc:
                print(f"Warning: get_activity({act_id}) failed: {exc}", file=sys.stderr)
            existing_store[act_key] = {
                "summary": act,
                "detail": detail,
            }
            new_json += 1

        fit_path = ACTIVITIES_DIR / f"{act_key}.fit"
        if not fit_path.exists():
            try:
                zip_bytes = client.download_activity(int(act_id))
                with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
                    fit_names = [n for n in zf.namelist() if n.lower().endswith(".fit")]
                    if fit_names:
                        fit_path.write_bytes(zf.read(fit_names[0]))
                        new_fits += 1
                    else:
                        (ACTIVITIES_DIR / f"{act_key}.zip").write_bytes(zip_bytes)
            except (GarminPersonalApiError, zipfile.BadZipFile) as exc:
                print(f"Warning: download_activity({act_id}) failed: {exc}", file=sys.stderr)

    # Sort newest first by activityId descending
    sorted_store = dict(
        sorted(existing_store.items(), key=lambda kv: int(kv[0]) if kv[0].isdigit() else 0, reverse=True)
    )
    ACTIVITIES_JSON_PATH.write_text(
        json.dumps(sorted_store, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return new_json, new_fits


def _extract_date(obj: dict[str, Any]) -> str | None:
    for key in ("calendarDate", "date", "summaryDate"):
        val = obj.get(key)
        if isinstance(val, str) and len(val) >= 10:
            return val[:10]
    return None


def fetch_sleep_scores(
    client: GarminPersonalApiClient, start_date: str, end_date: str
) -> dict[str, int]:
    scores: dict[str, int] = {}
    try:
        data = client.get_daily_sleep_summaries(start_date, end_date)
    except GarminPersonalApiError:
        data = None
    items = data if isinstance(data, list) else (data or {}).get("dailySleepDTOs", [])
    for item in items:
        d = _extract_date(item)
        if not d:
            continue
        RECOVERY_RAW.setdefault(d, {})["sleep"] = item
        score = (
            (item.get("sleepScores") or {}).get("overall", {}).get("value")
            if isinstance(item.get("sleepScores"), dict)
            else None
        )
        if score is None:
            score = item.get("sleepScore")
        if score is not None:
            scores[d] = int(round(score))
    return scores


def fetch_hrv(
    client: GarminPersonalApiClient, start_date: str, end_date: str
) -> dict[str, tuple[int | None, int | None]]:
    hrv_map: dict[str, tuple[int | None, int | None]] = {}
    try:
        data = client.get_daily_hrv_summaries(start_date, end_date)
    except GarminPersonalApiError:
        data = None
    items = (
        data
        if isinstance(data, list)
        else (data or {}).get("hrvSummaries", []) or (data or {}).get("summaries", [])
    )
    for item in items:
        d = _extract_date(item)
        if not d:
            continue
        RECOVERY_RAW.setdefault(d, {})["hrv"] = item
        last_night = item.get("lastNightAvg") or item.get("lastNight")
        weekly = item.get("weeklyAvg")
        hrv_map[d] = (
            int(round(last_night)) if last_night is not None else None,
            int(round(weekly)) if weekly is not None else None,
        )
    return hrv_map


def fetch_resting_hr(
    client: GarminPersonalApiClient, start_date: str, end_date: str
) -> dict[str, int]:
    rhr_map: dict[str, int] = {}
    try:
        data = client.get_daily_summaries(start_date, end_date)
    except GarminPersonalApiError:
        data = None
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        items = (
            data.get("data")
            or data.get("dailySummaries")
            or data.get("userDailySummaries")
            or []
        )
    else:
        items = []

    for item in items:
        if not isinstance(item, dict):
            continue
        d = _extract_date(item)
        if not d:
            continue
        RECOVERY_RAW.setdefault(d, {})["dailySummary"] = item
        rhr = (
            item.get("restingHeartRate")
            or item.get("restingHeartRateValue")
            or item.get("restingHeartRateInBeatsPerMinute")
        )
        if rhr is not None:
            rhr_map[d] = int(round(rhr))

    cur = dt.date.fromisoformat(start_date)
    end = dt.date.fromisoformat(end_date)
    while cur <= end:
        d = cur.isoformat()
        if d not in rhr_map:
            try:
                hr_data = client.get_daily_heart_rate(d)
            except GarminPersonalApiError:
                hr_data = None
            if isinstance(hr_data, dict):
                RECOVERY_RAW.setdefault(d, {})["dailyHeartRate"] = {
                    k: v
                    for k, v in hr_data.items()
                    if k not in ("heartRateValues", "heartRateValueDescriptors")
                }
                rhr = hr_data.get("restingHeartRate") or hr_data.get("restingHeartRateValue")
                if rhr is not None:
                    rhr_map[d] = int(round(rhr))
        cur += dt.timedelta(days=1)

    return rhr_map


def _bb_level_index(item: dict[str, Any]) -> int:
    """Index of the Body Battery level inside each bodyBatteryValuesArray entry."""
    for desc in item.get("bodyBatteryValueDescriptorDTOList") or item.get("bodyBatteryValueDescriptorsDTOList") or []:
        key = str(desc.get("bodyBatteryValueDescriptorKey") or desc.get("key") or "").lower()
        if "level" in key:
            idx = desc.get("bodyBatteryValueDescriptorIndex", desc.get("index"))
            if isinstance(idx, int):
                return idx
    return 1


def fetch_body_battery(
    client: GarminPersonalApiClient, start_date: str, end_date: str
) -> dict[str, int]:
    """Daily Body Battery PEAK (highest level reached).

    Note: Garmin's `charged` field is how much was recharged (e.g. overnight), not the peak.
    It is stored in garmin-recovery.json for reference but never used as the peak.
    """
    bb_map: dict[str, int] = {}
    try:
        data = client.get_daily_body_battery(start_date, end_date)
    except GarminPersonalApiError:
        data = None
    items = data if isinstance(data, list) else (data or {}).get("bodyBatteryReports", [])
    for item in items:
        d = _extract_date(item)
        if not d:
            continue
        peak = item.get("bodyBatteryHighestValue") or item.get("highestValue") or item.get("highest")
        vals = item.get("bodyBatteryValuesArray")
        if peak is None and isinstance(vals, list):
            idx = _bb_level_index(item)
            nums = [
                v[idx]
                for v in vals
                if isinstance(v, (list, tuple)) and len(v) > idx and isinstance(v[idx], (int, float))
            ]
            if nums:
                peak = max(nums)
        RECOVERY_RAW.setdefault(d, {})["bodyBattery"] = {
            k: v for k, v in item.items() if k != "bodyBatteryValuesArray"
        } | {"peakComputed": peak}
        if peak is not None:
            bb_map[d] = int(round(peak))
    return bb_map


RECOVERY_RAW: dict[str, dict[str, Any]] = {}
RECOVERY_JSON_PATH = REPO_DIR / "garmin-recovery.json"


def save_recovery_raw() -> None:
    store: dict[str, Any] = {}
    if RECOVERY_JSON_PATH.exists():
        try:
            store = json.loads(RECOVERY_JSON_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            store = {}
    for d, parts in RECOVERY_RAW.items():
        store.setdefault(d, {}).update(parts)
    RECOVERY_JSON_PATH.write_text(
        json.dumps(dict(sorted(store.items())), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def build_row(
    date_str: str,
    activities: dict[str, dict[str, list[float]]],
    sleep_scores: dict[str, int],
    hrv_map: dict[str, tuple[int | None, int | None]],
    rhr_map: dict[str, int],
    bb_map: dict[str, int],
    existing: list[Any] | None = None,
) -> list[Any]:
    day_acts = activities.get(date_str, {})
    run_val = day_acts.get("run", 0)
    bike_val = day_acts.get("bike", 0)
    swim_val = day_acts.get("swim", 0)
    hike_val = day_acts.get("hike", 0)
    sleep_val = sleep_scores.get(date_str)
    hn_val, hw_val = hrv_map.get(date_str, (None, None))
    rhr_val = rhr_map.get(date_str)
    bb_val = bb_map.get(date_str)
    note_val = ""

    if existing:
        run_val = run_val or existing[1]
        bike_val = bike_val or existing[2]
        swim_val = swim_val or existing[3]
        hike_val = hike_val or existing[4]
        sleep_val = sleep_val if sleep_val is not None else existing[5]
        hn_val = hn_val if hn_val is not None else existing[6]
        hw_val = hw_val if hw_val is not None else existing[7]
        rhr_val = rhr_val if rhr_val is not None else existing[8]
        bb_val = bb_val if bb_val is not None else existing[9]
        note_val = existing[10]

    return [
        date_str,
        run_val,
        bike_val,
        swim_val,
        hike_val,
        sleep_val,
        hn_val,
        hw_val,
        rhr_val,
        bb_val,
        note_val,
    ]


def git_commit_and_push(last_date: str) -> None:
    paths = [HTML_PATH.name, ACTIVITIES_JSON_PATH.name, ACTIVITIES_DIR.name, RECOVERY_JSON_PATH.name]
    existing_paths = [p for p in paths if (REPO_DIR / p).exists()]
    subprocess.run(["git", "add", *existing_paths], cwd=REPO_DIR, check=True)
    status = subprocess.run(
        ["git", "diff", "--cached", "--quiet"], cwd=REPO_DIR, check=False
    )
    if status.returncode == 0:
        print("No changes staged for commit.")
        return
    msg = f"Sync Garmin data through {last_date}"
    subprocess.run(["git", "commit", "-m", msg], cwd=REPO_DIR, check=True)
    subprocess.run(["git", "push"], cwd=REPO_DIR, check=True)
    print(f"Committed and pushed: {msg}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--since", help="Override start date (YYYY-MM-DD) for fetching activities/metrics.")
    parser.add_argument("--dry-run", action="store_true", help="Do not write or push changes.")
    parser.add_argument("--no-push", action="store_true", help="Write changes without git commit/push.")
    args = parser.parse_args()

    html = HTML_PATH.read_text(encoding="utf-8")
    rows = parse_raw_rows(html)
    if not rows:
        raise ValueError("RAW in training-log.html is empty")

    last_date_str = rows[-1][0]
    last_date = dt.date.fromisoformat(last_date_str)
    today = dt.date.today()
    if last_date > today:
        print(f"Last date in RAW ({last_date_str}) is in the future relative to {today}.")
        return 0

    fetch_start_str = args.since.strip() if args.since else last_date_str
    fetch_start = dt.date.fromisoformat(fetch_start_str)
    if fetch_start > today:
        fetch_start = today
        fetch_start_str = today.isoformat()

    end_date_str = today.isoformat()
    api_key = resolve_api_key()
    with PersonalApiAuthenticator() as auth:
        token = auth.obtain_token(api_key)

    with GarminPersonalApiClient(token.access_token) as client:
        activity_items = fetch_activity_list(client, fetch_start_str, end_date_str)
        activities = aggregate_activities_by_date(activity_items)
        sleep_scores = fetch_sleep_scores(client, fetch_start_str, end_date_str)
        hrv_map = fetch_hrv(client, fetch_start_str, end_date_str)
        rhr_map = fetch_resting_hr(client, fetch_start_str, end_date_str)
        bb_map = fetch_body_battery(client, fetch_start_str, end_date_str)

        if not args.dry_run:
            new_json, new_fits = sync_activity_files(client, activity_items)
            print(f"Activities synced: {len(activity_items)} fetched, {new_json} new JSON, {new_fits} new .fit files")

    row_by_date = {r[0]: r for r in rows}
    cur = fetch_start
    while cur <= today:
        d_str = cur.isoformat()
        existing = row_by_date.get(d_str)
        if existing is not None or cur > last_date:
            row_by_date[d_str] = build_row(
                d_str,
                activities,
                sleep_scores,
                hrv_map,
                rhr_map,
                bb_map,
                existing=existing,
            )
        cur += dt.timedelta(days=1)

    updated_rows = [row_by_date[d] for d in sorted(row_by_date)]
    new_raw_block = format_raw_rows(updated_rows)
    new_html = RAW_RE.sub(rf"\g<1>{new_raw_block}\g<3>", html, count=1)
    asof_str = format_asof(dt.datetime.now())
    new_html = ASOF_RE.sub(f'const ASOF="{asof_str}";', new_html, count=1)

    if args.dry_run:
        print(
            f"Dry run complete. Activities found: {len(activity_items)}, "
            f"Rows: {len(rows)} -> {len(updated_rows)}, ASOF={asof_str}"
        )
        return 0

    HTML_PATH.write_text(new_html, encoding="utf-8")
    save_recovery_raw()
    print(f"Updated {HTML_PATH.name}: {len(rows)} -> {len(updated_rows)} rows, ASOF={asof_str}")

    if not args.no_push:
        git_commit_and_push(end_date_str)

    return 0


if __name__ == "__main__":
    sys.exit(main())
