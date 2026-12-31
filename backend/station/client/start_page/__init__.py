"""The page of the start window, put together from its files: the window loads one text."""

from pathlib import Path

_HERE = Path(__file__).parent
SCRIPTS = ("tools.js", "server.js", "client.js", "plcs.js", "report.js", "main.js")


def page() -> str:
    def text(name: str) -> str:
        return (_HERE / name).read_text(encoding="utf-8")

    return (
        text("page.html")
        .replace("/* style */", text("style.css"))
        .replace("/* scripts */", "\n".join(text(name) for name in SCRIPTS))
    )
