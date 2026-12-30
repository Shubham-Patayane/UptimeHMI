"""Fewer points for a long trend."""

from typing import Any


def downsample(samples: list[dict[str, Any]], points: int) -> list[dict[str, Any]]:
    """Average numeric tags into `points` buckets. A missing or bad reading becomes a gap."""
    if points <= 0 or len(samples) <= points:
        return samples
    start, end = samples[0]["at"], samples[-1]["at"]
    span = max(1, end - start)
    buckets: list[list[dict[str, Any]]] = [[] for _ in range(points)]
    for sample in samples:
        index = min(points - 1, (sample["at"] - start) * points // (span + 1))
        buckets[index].append(sample)
    out: list[dict[str, Any]] = []
    for group in buckets:
        if not group:
            continue
        tags = {tag for sample in group for tag in sample["values"]}
        values: dict[str, Any] = {}
        quality: dict[str, Any] = {}
        for tag in tags:
            present = [sample for sample in group if tag in sample["values"]]
            marks = [(sample.get("quality") or {}).get(tag) for sample in present]
            if len(present) != len(group) or any(
                mark and mark.get("good") is False for mark in marks
            ):
                continue
            held = [sample["values"][tag] for sample in present]
            numbers = [
                value
                for value in held
                if isinstance(value, int | float) and not isinstance(value, bool)
            ]
            values[tag] = (
                sum(numbers) / len(numbers) if numbers and len(numbers) == len(held) else held[-1]
            )
            if marks and marks[-1]:
                quality[tag] = marks[-1]
        row: dict[str, Any] = {"at": group[-1]["at"], "values": values}
        if quality:
            row["quality"] = quality
        out.append(row)
    return out
