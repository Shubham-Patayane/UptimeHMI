"""Cases shared with the front end: one good example, and what each case changes in it."""

import copy
import json
from pathlib import Path
from typing import Any

FOLDER = Path(__file__).resolve().parents[3] / "contracts" / "vectors"


def read_vectors(name: str) -> Any:
    return json.loads((FOLDER / name).read_text(encoding="utf-8"))


def changed(base: Any, changes: dict[str, Any]) -> Any:
    """A copy of base with each dotted path set to its value; null takes the key out."""
    result = copy.deepcopy(base)
    for path, value in changes.items():
        *parents, last = path.split(".")
        target = result
        for key in parents:
            target = target[int(key) if isinstance(target, list) else key]
        if value is None:
            del target[last]
        else:
            target[last] = value
    return result


def layout_cases() -> list[dict[str, Any]]:
    """Every case with its full `input`, and the `output` or `error` it must give."""
    shared = read_vectors("layout-vectors.json")
    base = shared["layout"]
    for page in base["pages"]:
        page["widgets"] = [{**widget, "style": shared["style"]} for widget in page["widgets"]]
    cases = []
    for case in shared["cases"]:
        value = case["input"] if "input" in case else changed(base, case["change"])
        result = {"error": case["error"]} if "error" in case else {}
        if not result:
            result = {"output": {**value, **case.get("adds", {})}}
        cases.append({"why": case["why"], "input": value, **result})
    return cases


def theme_cases() -> list[dict[str, Any]]:
    """Every case with its full `themes`, and whether they are `ok`."""
    shared = read_vectors("theme-vectors.json")
    return [
        {
            **case,
            "themes": (
                [changed(shared["theme"], changes) for changes in case["themes"]]
                if isinstance(case["themes"], list)
                else case["themes"]
            ),
        }
        for case in shared["cases"]
    ]
