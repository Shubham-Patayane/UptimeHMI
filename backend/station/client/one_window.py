"""Only one start window per Windows user: a second start brings the first one to the front."""

import contextlib
import hashlib
import sys
from pathlib import Path
from typing import Any

WINDOW_TITLE = "UptimeHMI · This PC"
_ALREADY_EXISTS = 183
_RESTORE = 9
_SHUTTING_DOWN = 0x2000


def claim(base: Path) -> Any | None:
    """A handle to keep while the window is open, or None when another one is open already."""
    if sys.platform != "win32":
        return object()
    import ctypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.restype = ctypes.c_void_p
    name = hashlib.sha256(str(base.resolve()).lower().encode()).hexdigest()[:20]
    handle = kernel.CreateMutexW(None, False, f"Local\\UptimeHMI-{name}")
    if handle and ctypes.get_last_error() == _ALREADY_EXISTS:
        kernel.CloseHandle(ctypes.c_void_p(handle))
        return None
    return handle or object()


def bring_to_front() -> None:
    if sys.platform != "win32":
        return
    import ctypes

    user = ctypes.WinDLL("user32")
    user.FindWindowW.restype = ctypes.c_void_p
    with contextlib.suppress(OSError):
        if window := user.FindWindowW(None, WINDOW_TITLE):
            user.ShowWindow(ctypes.c_void_p(window), _RESTORE)
            user.SetForegroundWindow(ctypes.c_void_p(window))


def windows_is_shutting_down() -> bool:
    """Then the window closes without asking; a question would hold up the PC."""
    if sys.platform != "win32":
        return False
    import ctypes

    return bool(ctypes.WinDLL("user32").GetSystemMetrics(_SHUTTING_DOWN))
