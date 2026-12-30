"""Shows a page of the server in its own app window."""

import os
import subprocess
from pathlib import Path

from station.client.desktop import TITLE, command


def open_panel(url: str, profile: Path, kiosk: bool) -> subprocess.Popen[bytes]:
    """Each panel gets its own process, with its own cookies."""
    args = command("--panel", url, "--profile", str(profile), *(["--kiosk"] if kiosk else []))
    return subprocess.Popen(args, close_fds=True)


def allow_downloads() -> None:
    """Exports are downloads; the window refuses them by default. Windows asks where to save."""
    import webview

    webview.settings["ALLOW_DOWNLOADS"] = True


def run_panel(url: str, profile: Path, kiosk: bool) -> None:
    """A native WebView2 window; the server's certificate is trusted through the Windows store at pairing."""
    import webview

    allow_downloads()
    # Panels run for days: keep the renderer awake when the window is covered or the screen is locked.
    os.environ.setdefault(
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        "--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows"
        " --disable-renderer-backgrounding --disable-background-timer-throttling",
    )
    webview.create_window(
        TITLE, url, width=1280, height=800, fullscreen=kiosk, background_color="#0a0c0f"
    )
    webview.start(
        gui="edgechromium",
        private_mode=False,
        storage_path=str(profile),
        icon=str(Path(__file__).parent / "uptime_hmi.ico"),
    )
