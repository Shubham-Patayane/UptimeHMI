#!/usr/bin/env python
"""Packaged entry point for UptimeHMI (Nuitka)."""

from __future__ import annotations

import sys
import traceback


class _NullStream:
    """Stand-in for stdout/stderr when running as a windowed exe."""

    encoding = "utf-8"

    def write(self, _data: object) -> int:
        return 0

    def flush(self) -> None:
        return None

    def isatty(self) -> bool:
        return False


if sys.stdout is None:
    sys.stdout = _NullStream()  # type: ignore[assignment]
if sys.stderr is None:
    sys.stderr = _NullStream()  # type: ignore[assignment]


def main() -> None:
    from station.client.launcher import main as run_launcher

    run_launcher()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        detail = f"{exc}\n\n{traceback.format_exc()}"
        try:
            import ctypes

            text = f"UptimeHMI failed to start:\n\n{detail}"
            ctypes.windll.user32.MessageBoxW(None, text, "UptimeHMI", 0x10)
        except Exception:
            pass
        raise SystemExit(1) from exc
