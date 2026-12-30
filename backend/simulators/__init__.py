"""Simulated PLCs, to try and test UptimeHMI without hardware. See README.md to add one.

This package stands beside `station` and never imports it: a simulated PLC knows only what any PLC
knows. `station` in turn runs without one, and starts them through `catalog.py` and `cli.py`.
"""
