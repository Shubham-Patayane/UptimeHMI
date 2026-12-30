"""The commands uptimehmi-opc-demo, uptimehmi-modbus-demo and uptimehmi-opc-farm."""

import argparse
import asyncio
import contextlib
import ipaddress
from pathlib import Path

from simulators.catalog import SimulatedPlc, speaking

_HOST_HELP = "address of this PC to listen on, so other PCs can connect (default: only this PC)"


def _ipv4(host: str) -> bool:
    with contextlib.suppress(ValueError):
        return not ipaddress.IPv4Address(host).is_unspecified
    return False


def _named(plcs: dict[str, SimulatedPlc]) -> str:
    return ", ".join(f"{name}: {plc.title} (port {plc.port})" for name, plc in plcs.items())


def opc_farm() -> None:
    from simulators.opcua.farm import DEFAULT_BASE_PORT, DEFAULT_COUNT, Farm

    parser = argparse.ArgumentParser(
        prog="uptimehmi-opc-farm", description="Several loopback OPC UA PLCs"
    )
    parser.add_argument(
        "--count", type=int, default=DEFAULT_COUNT, help="how many PLCs to start (1–50)"
    )
    parser.add_argument(
        "--base-port", type=int, default=DEFAULT_BASE_PORT, help="first loopback port"
    )
    parser.add_argument("--tags", type=int, default=8, help="numeric tags on each PLC")
    args = parser.parse_args()

    async def serve() -> None:
        farm = await Farm(args.count, args.base_port, args.tags).start()
        print(f"UptimeHMI · {args.count} loopback farm PLCs")
        for endpoint in farm.endpoints:
            print(f"  {endpoint}")
        try:
            await asyncio.Event().wait()
        finally:
            await farm.stop()

    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(serve())


def modbus_demo() -> None:
    devices = speaking("modbus")
    parser = argparse.ArgumentParser(
        prog="uptimehmi-modbus-demo", description="Simulated Modbus TCP device"
    )
    parser.add_argument("--device", choices=list(devices), default="modbus", help=_named(devices))
    parser.add_argument("--host", default="127.0.0.1", help=_HOST_HELP)
    args = parser.parse_args()
    if not _ipv4(args.host):
        parser.error("--host takes one IPv4 address of this PC")
    device = devices[args.device]
    print(f"UptimeHMI · simulated Modbus TCP device · {args.host}:{device.port} · unit 1")
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(device.load()(device.port, args.host).run())


def opc_demo() -> None:
    from simulators.opcua.server import DemoServer

    plants = speaking("opcua")
    parser = argparse.ArgumentParser(prog="uptimehmi-opc-demo", description="OPC UA PLC simulator")
    parser.add_argument(
        "--plant",
        choices=list(plants),
        default="heating",
        help=_named(plants),
    )
    parser.add_argument("--port", type=int, help="defaults to the plant's port")
    parser.add_argument(
        "--secure",
        action="store_true",
        help="SignAndEncrypt / Basic256Sha256; required for any port but the plant's default",
    )
    parser.add_argument("--host", default="127.0.0.1", help=f"{_HOST_HELP}; needs --secure")
    parser.add_argument(
        "--login",
        metavar="NAME:PASSWORD",
        help="refuse everybody but this user; needs --secure",
    )
    args = parser.parse_args()
    user, _, password = (args.login or "").partition(":")
    if args.login and not (user and password):
        parser.error("--login takes a name and a password, for example hmi:secret")
    if not _ipv4(args.host):
        parser.error("--host takes one IPv4 address of this PC")
    if not args.secure and (args.host != "127.0.0.1" or args.login):
        parser.error("--host and --login need --secure")
    usual = plants[args.plant].port
    port = args.port or usual
    if port != usual and not args.secure:
        parser.error(f"--secure is required for any port but {usual}")

    async def serve() -> None:
        server = await DemoServer(
            port,
            Path(f"data/opc-demo-{args.plant}"),
            secure=args.secure,
            plant=args.plant,
            host=args.host,
            login=(user, password) if args.login else None,
        ).start()
        mode = "SignAndEncrypt" if args.secure else "no security"
        print(f"UptimeHMI · {args.plant} demo · {server.endpoint} · {mode} · Objects > UptimeHmi")
        print("Writable nodes:")
        for name in server.plant.WRITABLE:
            kind, initial, span = server.plant.NODES[name]
            limits = f" {span[0]:g}–{span[1]:g}" if span else ""
            print(f"  ns=1;s={name} ({kind.name}{limits}, default {initial})")
        if args.secure:
            print(f"Server certificate: {server.server_der}")
            print(f"Trust station certificates by copying them (.der) into: {server.trusted}")
        try:
            await asyncio.Event().wait()
        finally:
            await server.stop()

    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(serve())
