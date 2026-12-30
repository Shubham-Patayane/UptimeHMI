"""Tags that projects of one server share. Twin of `sharedTags.ts` in the model package.

* `shares`: what this project offers, and to which projects.
* `sharedTags`: tags of other projects that this one shows and uses. They are read-only, `sh_` IDs.

A project never writes another project's PLC: it only gets values and decides itself what to do.
"""

import re
from typing import Any

from station.core.wire import InputError, field, has_control, is_finite, text_length
from station.sync.config import is_safe_id

SHARE_LIMIT = 256
SHARED_LIMIT = 64
EVERYONE = "all"
_ID = re.compile(r"sh_[A-Za-z0-9_]{1,60}", re.ASCII)
_SOURCE = re.compile(r"[A-Za-z0-9_-]{1,64}", re.ASCII)


def is_shared(tag_id: str) -> bool:
    return tag_id.startswith("sh_")


def _is_project(value: Any) -> bool:
    return isinstance(value, str) and is_safe_id(value)


def _text(value: Any, limit: int, least: int = 0) -> bool:
    return (
        isinstance(value, str)
        and text_length(value) <= limit
        and len(value.strip()) >= least
        and not has_control(value)
    )


def parse_shared_tags(value: Any) -> list[dict[str, Any]]:
    """The tags taken from other projects."""
    if not isinstance(value, list) or len(value) > SHARED_LIMIT:
        raise InputError(f"Use up to {SHARED_LIMIT} tags from other projects")
    parsed: list[dict[str, Any]] = []
    for tag in value:
        tag_id, source = field(tag, "id"), field(tag, "source")
        if not isinstance(tag_id, str) or not _ID.fullmatch(tag_id):
            raise InputError("Tags from other projects need IDs of the form sh_name")
        if not _is_project(field(tag, "project")) or not isinstance(source, str):
            raise InputError(f"{tag_id}: choose a project and one of its tags")
        if not _SOURCE.fullmatch(source) or is_shared(source):
            raise InputError(f"{tag_id}: choose a tag that belongs to the other project itself")
        if not _text(tag.get("label"), 48, 1) or not _text(tag.get("unit"), 16):
            raise InputError(f"{tag_id}: invalid label or unit")
        kind, low, high = tag.get("type"), tag.get("min"), tag.get("max")
        if kind not in ("number", "boolean"):
            raise InputError(f"{tag_id}: choose number or boolean")
        if kind == "boolean":
            low, high = 0, 1
        elif not is_finite(low) or not is_finite(high) or low >= high:
            raise InputError(f"{tag_id}: enter a valid display range: minimum below maximum")
        parsed.append(
            {
                "id": tag_id,
                "label": tag["label"].strip(),
                "unit": tag["unit"].strip(),
                "type": kind,
                "min": low,
                "max": high,
                "project": tag["project"],
                "source": source,
            }
        )
    if len({tag["id"] for tag in parsed}) != len(parsed):
        raise InputError("Tags from other projects need unique IDs")
    return parsed


def shared_signals(tags: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The read-only catalog entries of tags from other projects."""
    keys = ("id", "label", "unit", "type", "min", "max")
    return [{**{key: tag[key] for key in keys}, "writable": False} for tag in tags]


def parse_shares(value: Any, own: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """What this project offers. An entry whose tag was removed is dropped, so removing a tag also ends
    sharing it."""
    if not isinstance(value, list) or len(value) > SHARE_LIMIT:
        raise InputError(f"Share up to {SHARE_LIMIT} tags")
    known = {tag["id"] for tag in own}
    parsed: dict[str, dict[str, Any]] = {}
    for share in value:
        tag, projects = field(share, "tag"), field(share, "with")
        if not isinstance(tag, str) or tag in parsed:
            raise InputError("Share each tag once")
        if projects != EVERYONE and (
            not isinstance(projects, list)
            or not projects
            or len(projects) > SHARE_LIMIT
            or not all(_is_project(item) for item in projects)
        ):
            raise InputError("Choose the projects that may use a shared tag")
        if tag in known:
            allowed = EVERYONE if projects == EVERYONE else list(dict.fromkeys(projects))
            parsed[tag] = {"tag": tag, "with": allowed}
    return list(parsed.values())


def shared_with(shares: list[dict[str, Any]], project: str) -> set[str]:
    """The tags of `shares` that `project` may use."""
    return {
        share["tag"] for share in shares if share["with"] == EVERYONE or project in share["with"]
    }
