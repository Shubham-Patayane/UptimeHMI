"""Single entry point for the packaged app.

uptimehmi-app                       open the start window (buttons for the parts below)
uptimehmi-app --server              run the projects server (set it up in the start window first)
uptimehmi-app --client              open the start window and connect to the last server at once
uptimehmi-app --panel URL           show one server page in an app window (--kiosk for full screen)
uptimehmi-app --opc-demo heating    run the simulated heating PLC on this PC
uptimehmi-app --modbus-demo         run a simulated Modbus TCP device on this PC
"""

import argparse
import contextlib
import os
import sys
from pathlib import Path

from station.client.desktop import TITLE, home
from station.client.panel_window import run_panel
from station.client.server_setup import run_server, server_file


def main() -> None:
    # Output goes to a log file when the start window runs this mode; the locale code page cannot encode "→".
    for stream in (sys.stdout, sys.stderr):
        with contextlib.suppress(AttributeError):
            stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    if len(sys.argv) > 1 and sys.argv[1] == "--worker":
        from station.server.worker import main as worker

        sys.argv = [sys.argv[0], *sys.argv[2:]]
        worker()
        return
    if len(sys.argv) > 1 and sys.argv[1] == "--opc-demo":
        from simulators.cli import opc_demo

        sys.argv = [sys.argv[0], "--plant", *sys.argv[2:]]
        home().mkdir(parents=True, exist_ok=True)
        os.chdir(home())
        opc_demo()
        return
    if len(sys.argv) > 1 and sys.argv[1] == "--modbus-demo":
        from simulators.cli import modbus_demo

        sys.argv = [sys.argv[0], *sys.argv[2:]]
        modbus_demo()
        return
    parser = argparse.ArgumentParser(prog="uptimehmi-app", description=TITLE)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--server", action="store_true", help="run as the projects server")
    mode.add_argument("--client", action="store_true", help="connect to a server and show panels")
    mode.add_argument("--panel", metavar="URL", help="show one server page in an app window")
    parser.add_argument("--profile", type=Path, help="folder for the panel window's cookies")
    parser.add_argument("--kiosk", action="store_true", help="show the panel full screen")
    args = parser.parse_args()
    base = home()
    if args.panel:
        run_panel(args.panel, args.profile or base / "client" / "window", args.kiosk)
    elif args.server and server_file(base).is_file():
        run_server(base)
    else:
        from station.client.start_panel import run

        run(base, client=args.client)


if __name__ == "__main__":
    main()
