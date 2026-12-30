"""Timing and buffer limits for the client data logger."""

FETCH_SECONDS = 1.0
# How often a client checks the server's sync plan, and a PLC logger its PLC connection settings.
PLAN_SECONDS = 15.0
SOURCE_SECONDS = 60.0
# How often a client tells the server that it is alive and whether it logs.
PRESENCE_SECONDS = 2.0
_PLC_STEP_SECONDS = 0.05
_FASTEST_POLL_MS = 100
_PLC_BUFFER = 1200
_RATE_WINDOW_MS = 5000
_PENDING_LIMIT = 100_000
_BODY_LIMIT = 64 * 1024
