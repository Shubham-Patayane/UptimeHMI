"""What the desktop app shares: the data folder, small settings files and its other processes."""

import contextlib
import os
import subprocess
import sys
from pathlib import Path

TITLE = "UptimeHMI"
ICON = Path(__file__).parent / "uptime_hmi.ico"
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def home() -> Path:
    """Source checkouts keep using ./data; the packaged app stores data per Windows user."""
    if os.environ.get("UPTIME_HMI_HOME"):
        return Path(os.environ["UPTIME_HMI_HOME"])
    if getattr(sys, "frozen", False) or "__compiled__" in globals():
        return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "UptimeHmi"
    return Path.cwd()


def command(*args: str) -> list[str]:
    """Run this program again in another mode; a packaged executable has no `python -m`."""
    if getattr(sys, "frozen", False) or "__compiled__" in globals():
        return [sys.executable, *args]
    return [sys.executable, "-m", "station.client.launcher", *args]


def end(process: subprocess.Popen[bytes]) -> None:
    """End another process of this app, with everything it started itself."""
    if process.poll() is not None:
        return
    if sys.platform == "win32":
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
            capture_output=True,
            creationflags=NO_WINDOW,
        )
    else:
        process.terminate()
    with contextlib.suppress(subprocess.TimeoutExpired):
        process.wait(5)
