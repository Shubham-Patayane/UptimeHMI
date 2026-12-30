"""The control tags of a PLC that decides who may write."""

from typing import Any


def _number(tag: str, node: str, high: int, writable: bool = True) -> dict[str, Any]:
    return {
        "id": tag,
        "label": node,
        "type": "number",
        "unit": "",
        "min": 0,
        "max": high,
        "node": f"ns=1;s={node}",
        "writable": writable,
    }


CONTROL = [
    _number("ua_owner", "HmiOwner", 2, writable=False),
    _number("ua_server_beat", "HmiServerBeat", 30_000),
    _number("ua_client_beat", "HmiClientBeat", 30_000),
    _number("ua_step", "HmiStep", 64),
]


TAKEOVER = {
    "owner": "ua_owner",
    "serverBeat": "ua_server_beat",
    "clientBeat": "ua_client_beat",
    "step": "ua_step",
    "resume": "ask",
    "handBack": "auto",
}
