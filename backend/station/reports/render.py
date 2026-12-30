"""Printable HTML and CSV for a computed report."""

import html
from datetime import UTC, datetime, tzinfo
from typing import Any

from station.core import wire
from station.reports.parse import BUCKETS, ROW_LIMIT


def _stamp(at: int | None, zone: tzinfo | None) -> str:
    if at is None:
        return "—"
    moment = (
        datetime.fromtimestamp(at / 1000, zone)
        if zone
        else datetime.fromtimestamp(at / 1000).astimezone()
    )
    return moment.strftime("%Y-%m-%d %H:%M:%S %z")


def _duration(ms: int) -> str:
    seconds = ms // 1000
    hours, rest = divmod(seconds, 3600)
    return f"{hours}:{rest // 60:02d}:{rest % 60:02d}"


def _value(value: Any, unit: str = "") -> str:
    return "—" if value is None else f"{wire.display(value)}{f' {unit}' if unit else ''}"


def sparkline(
    points: list[tuple[int, float]], low: Any, high: Any, width: int = 240, height: int = 44
) -> str:
    """Inline SVG of the bucketed averages; empty buckets break the line instead of bridging a gap."""
    if not points or low is None or high is None:
        return '<span class="none">No samples</span>'
    span = high - low or 1
    pad = 3

    def y(value: float) -> float:
        return (
            round(height - pad - (value - low) / span * (height - 2 * pad), 1)
            if high != low
            else height / 2
        )

    lines, current, previous = [], [], None
    for bucket, value in points:
        if previous is not None and bucket != previous + 1 and current:
            lines.append(current)
            current = []
        current.append(f"{round(bucket * width / (BUCKETS - 1), 1)},{y(value)}")
        previous = bucket
    lines.append(current)
    shapes = "".join(
        (
            f'<polyline points="{" ".join(line)}"/>'
            if len(line) > 1
            else f'<circle cx="{line[0].split(",")[0]}" cy="{line[0].split(",")[1]}" r="1.5"/>'
        )
        for line in lines
    )
    return (
        f'<svg class="spark" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" '
        f'aria-label="Trend">{shapes}</svg>'
    )


_CSS = """
*{box-sizing:border-box}
body{margin:0;padding:24px;font:13px/1.45 'Segoe UI',system-ui,sans-serif;color:#182437;background:#fff}
header{border-bottom:2px solid #182437;padding-bottom:10px;margin-bottom:18px}
h1{font-size:20px;margin:0 0 4px}
h2{font-size:15px;margin:22px 0 8px}
header p{margin:0;color:#4d5a6e}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #dfe5ee;vertical-align:middle}
th{background:#f1f4f8;font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.spark{display:block}
.spark polyline{fill:none;stroke:#215fd5;stroke-width:1.6;stroke-linejoin:round}
.spark circle{fill:#215fd5}
.critical{color:#b42325;font-weight:600}
.none,.note{color:#657287}
@page{size:A4;margin:14mm}
@media print{
  body{padding:0;font-size:10pt}
  thead{display:table-header-group}
  tr,.spark{break-inside:avoid}
  h2{break-after:avoid}
}
"""


def render_html(report: dict[str, Any], zone: tzinfo | None = None) -> str:
    e = html.escape
    sections = report["sections"]
    title = f"{report['name']} · {_stamp(report['from'], zone)} – {_stamp(report['to'], zone)}"
    parts = [
        f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{e(title)}</title>'
        f"<style>{_CSS}</style></head><body>",
        f"<header><h1>{e(report['name'])}</h1><p>{e(report['project'])} · {e(_stamp(report['from'], zone))} – "
        f"{e(_stamp(report['to'], zone))}</p><p>Generated {e(_stamp(report['generatedAt'], zone))}</p></header>",
    ]
    if report["tags"]:
        summary, trend = "summary" in sections, "trend" in sections
        head = (
            "<th>Tag</th>"
            + (
                "".join(
                    f'<th class="num">{name}</th>'
                    for name in ("Min", "Max", "Average", "Last", "Samples")
                )
                if summary
                else ""
            )
            + ("<th>Trend</th>" if trend else "")
        )
        rows = []
        for tag in report["tags"]:
            cells = f'<td>{e(tag["label"])}<br><small class="note">{e(tag["id"])}</small></td>'
            if summary:
                cells += "".join(
                    f'<td class="num">{e(_value(tag[key], tag["unit"]))}</td>'
                    for key in ("min", "max", "avg", "last")
                )
                cells += f'<td class="num">{tag["count"]}</td>'
            if trend:
                cells += f"<td>{sparkline(tag['points'], tag['min'], tag['max'])}</td>"
            rows.append(f"<tr>{cells}</tr>")
        parts.append(
            f"<section><h2>{'Tag summary' if summary else 'Trends'}</h2><table><thead><tr>{head}</tr>"
            f"</thead><tbody>{''.join(rows)}</tbody></table></section>"
        )
    elif "summary" in sections or "trend" in sections:
        parts.append('<section><h2>Tag summary</h2><p class="note">No tags selected.</p></section>')
    if (alarms := report["alarms"]) is not None:
        parts.append("<section><h2>Alarms</h2>")
        if alarms["summary"]:
            parts.append(
                '<table><thead><tr><th>Alarm</th><th>Severity</th><th class="num">Occurrences</th>'
                '<th class="num">Active time</th></tr></thead><tbody>'
            )
            parts.extend(
                f'<tr><td>{e(item["label"])}</td><td class="{e(item["severity"])}">'
                f'{e(item["severity"])}</td><td class="num">{item["count"]}</td>'
                f'<td class="num">{_duration(item["activeMs"])}</td></tr>'
                for item in alarms["summary"]
            )
            parts.append(
                "</tbody></table><table><thead><tr><th>Alarm</th><th>Raised</th><th>Cleared</th>"
                "<th>Acknowledged</th></tr></thead><tbody>"
            )
            for row in alarms["events"]:
                cleared = (
                    "active"
                    if row["clearedAt"] is None
                    else f"{_stamp(row['clearedAt'], zone)} ({row['clearReason'] or 'normal'})"
                )
                ack = f"{row['ackBy']} · {_stamp(row['ackAt'], zone)}" if row["ackBy"] else "—"
                parts.append(
                    f"<tr><td>{e(row['label'])}</td><td>{e(_stamp(row['raisedAt'], zone))}</td>"
                    f"<td>{e(cleared)}</td><td>{e(ack)}</td></tr>"
                )
            parts.append("</tbody></table>")
            if alarms["truncated"]:
                parts.append(f'<p class="note">Showing the first {ROW_LIMIT} occurrences.</p>')
        else:
            parts.append('<p class="note">No alarms in this period.</p>')
        parts.append("</section>")
    if (activity := report["activity"]) is not None:
        parts.append("<section><h2>Activity</h2>")
        if activity["entries"]:
            parts.append(
                "<table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Detail</th></tr></thead><tbody>"
            )
            parts.extend(
                f"<tr><td>{e(_stamp(row['at'], zone))}</td><td>{e(row['actor'])}</td>"
                f"<td>{e(row['action'])}</td><td>{e(row['detail'])}</td></tr>"
                for row in activity["entries"]
            )
            parts.append("</tbody></table>")
            if activity["truncated"]:
                parts.append(f'<p class="note">Showing the first {ROW_LIMIT} entries.</p>')
        else:
            parts.append('<p class="note">No activity in this period.</p>')
        parts.append("</section>")
    parts.append("</body></html>")
    return "".join(parts)


def _cell(value: Any) -> str:
    text = "" if value is None else wire.display(value)
    # Spreadsheets run cells that start with these characters as formulas.
    if text[:1] in ("=", "+", "-", "@", "\t", "\r"):
        text = f"'{text}"
    return f'"{text.replace('"', '""')}"' if any(ch in text for ch in ',"\r\n') else text


def _iso(at: int | None) -> str:
    return (
        ""
        if at is None
        else datetime.fromtimestamp(at / 1000, UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    )


def render_csv(report: dict[str, Any]) -> str:
    """One sheet with a block per section; times are UTC like the activity log export."""
    rows: list[list[Any]] = [
        ["Report", report["name"]],
        ["Project", report["project"]],
        ["From (UTC)", _iso(report["from"])],
        ["To (UTC)", _iso(report["to"])],
        ["Generated (UTC)", _iso(report["generatedAt"])],
    ]
    if report["tags"] and "summary" in report["sections"]:
        rows += [[], ["Tag", "Label", "Unit", "Min", "Max", "Average", "Last", "Samples"]]
        rows += [
            [
                tag["id"],
                tag["label"],
                tag["unit"],
                tag["min"],
                tag["max"],
                tag["avg"],
                tag["last"],
                tag["count"],
            ]
            for tag in report["tags"]
        ]
    if (alarms := report["alarms"]) is not None:
        rows += [[], ["Alarm", "Rule", "Severity", "Occurrences", "Active time (s)"]]
        rows += [
            [
                item["label"],
                item["ruleId"],
                item["severity"],
                item["count"],
                item["activeMs"] // 1000,
            ]
            for item in alarms["summary"]
        ]
        rows += [
            [],
            [
                "Alarm",
                "Rule",
                "Raised (UTC)",
                "Cleared (UTC)",
                "Clear reason",
                "Acknowledged by",
                "Acknowledged (UTC)",
            ],
        ]
        rows += [
            [
                row["label"],
                row["ruleId"],
                _iso(row["raisedAt"]),
                _iso(row["clearedAt"]),
                row["clearReason"],
                row["ackBy"],
                _iso(row["ackAt"]),
            ]
            for row in alarms["events"]
        ]
    if (activity := report["activity"]) is not None:
        rows += [[], ["Time (UTC)", "User", "Action", "Detail"]]
        rows += [
            [_iso(row["at"]), row["actor"], row["action"], row["detail"]]
            for row in activity["entries"]
        ]
    return "".join(",".join(_cell(value) for value in row) + "\r\n" for row in rows)


# --- Storage and schedule -----------------------------------------------------------------------
