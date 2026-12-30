"""Nuitka build plugin: keep the huge generated OPC UA modules as Python bytecode.

asyncua ships generated tables as Python code. Nuitka turns each into one giant C function, and gcc then
needs more than 7 GB of memory for a single file ("cc1.exe: out of memory"). The tables only run once, at
start, so compiling them brings no speed. As bytecode they are still inside the exe and work the same.

Used by build.cmd through --user-plugin.
"""

from nuitka.plugins.PluginBase import NuitkaPluginBase

BYTECODE_MODULES = (
    "asyncua.server.standard_address_space.standard_address_space_services_*",
    "asyncua.ua.uaprotocol_auto",
)


class UptimeHmiBuildPlugin(NuitkaPluginBase):
    """Tells Nuitka which modules not to compile to C."""

    plugin_name = "uptimehmi-build"
    plugin_desc = "Keep huge generated modules as bytecode."

    def decideCompilation(self, module_name):  # pylint: disable=invalid-name
        """Return 'bytecode' for the generated modules and None (no opinion) for all others."""
        is_match, _reason = module_name.matchesToShellPatterns(BYTECODE_MODULES)
        return "bytecode" if is_match else None
