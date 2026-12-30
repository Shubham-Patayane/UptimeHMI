"""UptimeHMI property bindings: a widget field may come from a tag, an expression, or the signed-in role."""

from __future__ import annotations

import re
from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError, text_length
from station.widgets.cards import bindable_keys
from station.widgets.rules import is_plugin_kind

BIND_ROLES = ("viewer", "operator", "engineer", "admin")
_KEY = re.compile(r"[a-zA-Z][a-zA-Z0-9]{0,31}")
_LIMIT = 8


def parse_binds(raw: Any, catalog: list[dict[str, Any]], kind: Any = None) -> dict[str, Any]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise InputError("Invalid property bindings")
    if len(raw) > _LIMIT:
        raise InputError(f"Use up to {_LIMIT} property bindings")
    allowed = set(bindable_keys(kind)) if kind is not None and not is_plugin_kind(kind) else None
    binds: dict[str, Any] = {}
    for key, value in raw.items():
        if not isinstance(key, str) or not _KEY.fullmatch(key) or not isinstance(value, dict):
            raise InputError("Invalid property binding")
        if allowed is not None and key not in allowed:
            raise InputError("That property cannot take a binding")
        source = value.get("from")
        if source == "tag":
            tag = value.get("tag")
            if (
                not isinstance(tag, str)
                or find_tag(tag, catalog) is None
                or set(value) != {"from", "tag"}
            ):
                raise InputError("A tag binding needs a known tag")
            binds[key] = {"from": "tag", "tag": tag}
        elif source == "expr":
            expr = value.get("expr")
            if (
                not isinstance(expr, str)
                or not expr.strip()
                or text_length(expr) > 200
                or set(value) != {"from", "expr"}
            ):
                raise InputError("An expression binding needs a short expression")
            binds[key] = {"from": "expr", "expr": expr}
        elif source == "role":
            role = value.get("role")
            if role not in BIND_ROLES or set(value) != {"from", "role"}:
                raise InputError("A role binding needs viewer, operator, engineer or admin")
            binds[key] = {"from": "role", "role": role}
        else:
            raise InputError("A binding comes from tag, expr or role")
    return binds
