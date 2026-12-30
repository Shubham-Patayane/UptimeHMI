"""Start several loopback OPC UA PLCs, subscribe from one station link, and print measured rates.

This records what this machine actually did. It does not claim the STACK-v2 50-PLC targets.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from simulators.opcua.farm import Farm, mapping
from station.opc import OpcLink
from station.opc import session as session_module


def rss_mb() -> float | None:
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = Counters()
        counters.cb = ctypes.sizeof(Counters)
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        psapi = ctypes.WinDLL("psapi", use_last_error=True)
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(Counters),
            wintypes.DWORD,
        ]
        psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
        if psapi.GetProcessMemoryInfo(
            kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb
        ):
            return counters.WorkingSetSize / (1024 * 1024)
        return None
    status = Path("/proc/self/statm")
    if status.is_file():
        pages = int(status.read_text().split()[1])
        return pages * os.sysconf("SC_PAGE_SIZE") / (1024 * 1024)
    return None


async def run(count: int, tags: int, seconds: float) -> None:
    farm = await Farm(count, None, tags).start()
    # The farm speaks without security, which only the simulated PLCs of this PC may do.
    session_module.DEMO_ENDPOINTS = (*session_module.DEMO_ENDPOINTS, *farm.endpoints)
    link = OpcLink(farm.endpoints, ROOT / "data" / "load-farm-client")
    source = {
        "endpoint": farm.endpoints[0],
        "endpoints": farm.endpoints[1:],
        "tags": [
            mapping(unit, slot, farm.endpoints[unit])
            for unit in range(count)
            for slot in range(tags)
        ],
    }
    cpu0 = time.process_time()
    wall0 = time.monotonic()
    try:
        link.connect(source)
        deadline = time.monotonic() + 20
        while link.status["state"] != "online" and time.monotonic() < deadline:
            link.tick()
            await asyncio.sleep(0.05)
        if link.status["state"] != "online":
            raise SystemExit(f"Farm link did not come online: {link.status}")
        seen = 0
        last = dict(link.values)
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            link.tick()
            await asyncio.sleep(0.05)
            now = link.values
            if now != last:
                seen += 1
                last = dict(now)
        wall = time.monotonic() - wall0
        cpu = time.process_time() - cpu0
        memory = rss_mb()
        print(f"plc_count={count}")
        print(f"tags_per_plc={tags}")
        print(f"tag_count={count * tags}")
        print(f"seconds={seconds:g}")
        print(f"value_changes={seen}")
        print(f"update_rate_hz={seen / seconds:.2f}")
        print(f"online_tags={len(link.values)}")
        print(f"cpu_s={cpu:.2f}")
        print(f"wall_s={wall:.2f}")
        print(f"cpu_percent={100 * cpu / wall:.1f}")
        if memory is not None:
            print(f"rss_mb={memory:.1f}")
        print(f"status={link.status['state']}")
    finally:
        await link.shut_down()
        await farm.stop()


def main() -> None:
    parser = argparse.ArgumentParser(description="Measure a local multi-PLC OPC UA farm")
    parser.add_argument("--count", type=int, default=4, help="simulated PLCs (1-50)")
    parser.add_argument("--tags", type=int, default=8, help="numeric tags on each PLC")
    parser.add_argument("--seconds", type=float, default=8, help="measurement window after connect")
    args = parser.parse_args()
    asyncio.run(run(args.count, args.tags, args.seconds))


if __name__ == "__main__":
    main()
