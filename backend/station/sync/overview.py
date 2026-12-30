from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

from station.core import wire


def _when(at: int | None) -> str:
    return (
        "—" if at is None else datetime.fromtimestamp(at / 1000, UTC).strftime("%Y-%m-%d %H:%M:%S")
    )


def _escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _card(station: dict[str, Any]) -> str:
    latest = station["latest"]
    rows = "".join(
        f"<div><dt>{_escape(tag)}</dt><dd>{_escape(wire.display(value))}</dd></div>"
        for tag, value in (latest["values"] if latest else {}).items()
    )
    return f"""
    <article><strong class="{station["state"]}">{station["state"]}</strong><h2>{_escape(station["stationId"])}</h2>
    <dl><div><dt>Last delivery</dt><dd>{_when(station["receivedAt"])}</dd></div>
    <div><dt>Latest sample</dt><dd>{_when(latest["at"] if latest else None)}</dd></div>
    {rows}</dl>
    <a href="/api/stations/{quote(station["stationId"], safe="")}/history">Recent history (JSON)</a></article>"""


def overview(stations: list[dict[str, Any]]) -> str:
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="5">
  <title>UptimeHMI · Station monitor</title><style>
  body{{font:16px system-ui;color:#182b39;background:#f0f4f6;margin:4vw}}
  main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:1rem}}
  article{{background:white;border:1px solid #cfdae0;border-radius:10px;padding:1.25rem}}
  h2{{margin:0;overflow-wrap:anywhere}}p,dt{{color:#516572}}a,.receiving{{color:#006854}}
  strong{{float:right;color:#985116}}dl{{font-variant-numeric:tabular-nums}}
  div{{display:flex;justify-content:space-between;gap:.5rem;padding:.4rem 0;border-bottom:1px solid #e6ecef}}
  dt,dd{{overflow-wrap:anywhere;margin:0}}
  </style></head><body><h1>UptimeHMI · Station monitor</h1>
  <p>Read only · UTC · Refreshes every 5 seconds.
  Receiving means data arrived recently; check sample time for freshness.</p>
  <main>{"".join(map(_card, stations))}
  </main></body></html>"""
