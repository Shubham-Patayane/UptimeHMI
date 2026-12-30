"""What an edited alarm rule means for its active alarm and for the audit trail."""

from typing import Any

from station.core import wire
from station.core.wire import dumps


def binding(project: dict[str, Any], rule: dict[str, Any]) -> str:
    """What triggers the rule. When this changes, an alarm raised before does not count any more."""
    mapping = next((tag for tag in project["opc"]["tags"] if tag["id"] == rule["tag"]), None)
    endpoint = mapping.get("endpoint") or project["opc"]["endpoint"] if mapping else None
    source = [endpoint, mapping["node"]] if mapping else None
    trigger = rule["state"] if rule["kind"] == "state" else [rule["threshold"], rule["hysteresis"]]
    return dumps([source, rule["tag"], rule["kind"], trigger])


def describe(rule: dict[str, Any]) -> str:
    """The rule in one line, for the audit trail."""
    if rule["kind"] == "state":
        trigger = f"is {wire.display(rule['state'])}"
    else:
        trigger = f"{rule['kind']} {wire.display(rule['threshold'])} · hysteresis {wire.display(rule['hysteresis'])}"
    delays = "".join(
        f" · {name} delay {rule[key] / 1000:g} s"
        for key, name in (("onDelayMs", "on"), ("offDelayMs", "off"))
        if rule.get(key)
    )
    disabled = "" if rule["enabled"] else " · disabled"
    notify = " · notify" if rule.get("notify") else ""
    return f"{rule['label']} ({rule['id']}) · {rule['severity']} · {rule['tag']} {trigger}{delays}{notify}{disabled}"
