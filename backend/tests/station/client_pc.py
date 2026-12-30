"""The client app without its windows, as a process of its own: data logger, sequence host and the projects running on it.

Prints one JSON line with the loopback address and token its panel would get, then runs until
stdin closes (a clean quit). Killing the process is a PC that lost power.
"""

import json
import os
import sys
from pathlib import Path

from station.client.logger import LoggerService
from station.sequences.host import SequenceHost


def main() -> None:
    folder, origin = Path(sys.argv[1]), sys.argv[2]
    logger = LoggerService(folder, origin)
    logger.start()
    sequences = SequenceHost(folder, origin, logger.client, name="Line PC", stations=True)
    sequences.start()
    logger.sequences = sequences
    print(
        json.dumps(
            {
                "pid": os.getpid(),
                "port": logger.port,
                "token": logger.token,
                "client": logger.client,
            }
        ),
        flush=True,
    )
    sys.stdin.read()
    sequences.stop()
    logger.stop()


if __name__ == "__main__":
    main()
