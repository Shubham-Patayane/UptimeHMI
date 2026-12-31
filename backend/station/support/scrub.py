"""Replaces private data in a text: the same name always gets the same stand-in, such as `user-1`,
so one can still see what belongs together. Secrets are left out altogether.

It knows the names that this installation uses and the common shapes of addresses, paths and keys.
Free text can still hold something private, so a person looks through a report before sending it.
"""

import ipaddress
import re
from collections.abc import Iterable, Mapping

REMOVED = "[removed]"
# These hosts say nothing about the plant.
_OPEN_HOSTS = ("localhost", "uptimehmi.com", "ping.uptimehmi.com", "github.com")
# Too common to stand for one person; replacing them would garble ordinary sentences.
_COMMON = {"admin", "administrator", "engineer", "operator", "user", "viewer", "server", "client"}
# Of a path, the part from one of these folders on belongs to the program and is useful.
_PROGRAM = re.compile(r"[\\/](?:station|simulators|site-packages|Lib|asyncio)[\\/].*$")

_KEY_BLOCK = re.compile(r"-----BEGIN [^-]+-----.*?(?:-----END [^-]+-----|\Z)", re.S)
_ASSIGNED = re.compile(
    r"(?i)([\w-]*(?:password|passwd|token|secret|api[_-]?key)[\"']?\s*[:=]\s*)"
    r"(?:\"[^\"\n]*\"?|'[^'\n]*'?|[^\s\"',;}]+)"
)
_BEARER = re.compile(r"(?i)\b(bearer|basic)\s+[\w.~+/=-]{8,}")
_LONG_KEY = re.compile(r"\b[0-9a-fA-F]{32,}\b|(?<![\w+-])[A-Za-z0-9+_-]{40,}={0,2}(?![\w+-])")
_FINGERPRINT = re.compile(r"\b(?:[0-9a-fA-F]{2}[:-]){5,}[0-9a-fA-F]{2}\b")
_MAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_URL = re.compile(
    r"\b(?P<scheme>[a-zA-Z][\w+.-]*)://(?:[^\s/@\"'<>]+@)?"
    r"(?P<host>\[[^\]\s]+\]|[^\s/:?#\"'<>()\[\],]+)(?P<port>:\d+)?(?P<rest>[^\s\"'<>)\]]*)"
)
_PATH = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\"'<>|*?\r\n:]*")
_SHARE = re.compile(r"(?<![\\\w:])\\\\+[\w.$-]+\\[^\"'<>|*?\r\n:]*")
_HOME = re.compile(r"/(?:home|Users)/[^/\s\"']+")
_IPV4 = re.compile(r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w]|\.\d)")
_IPV6 = re.compile(r"(?<![\w:.])[0-9a-fA-F:]*:[0-9a-fA-F:]*:[0-9a-fA-F:.]*(?![\w:])")


class Scrubber:
    def __init__(
        self, names: Mapping[str, Iterable[str]] | None = None, secrets: Iterable[str] = ()
    ) -> None:
        """`names` lists what is known to be private under its stand-in, such as `user`."""
        self._stand_ins: dict[tuple[str, str], str] = {}
        self._counts: dict[str, int] = {}
        self._secrets = sorted({s for s in secrets if len(s) >= 4}, key=len, reverse=True)
        known: dict[str, str] = {}
        for kind, values in (names or {}).items():
            for value in sorted(set(values)):
                if len(value) > 1 and not value.isdigit() and value.lower() not in _COMMON:
                    known.setdefault(value.lower(), self._stand_in(kind, value))
        self._known = known
        longest_first = "|".join(re.escape(v) for v in sorted(known, key=len, reverse=True))
        self._names = re.compile(rf"(?i)(?<!\w)(?:{longest_first})(?!\w)") if known else None

    def _stand_in(self, kind: str, value: str) -> str:
        key = (kind, value.lower())
        if key not in self._stand_ins:
            self._counts[kind] = self._counts.get(kind, 0) + 1
            self._stand_ins[key] = f"{kind}-{self._counts[kind]}"
        return self._stand_ins[key]

    def _address(self, value: str) -> str:
        """An IP address. Those of the PC itself stay, and so does what is no address."""
        try:
            address = ipaddress.ip_address(value)
        except ValueError:
            return value
        if address.is_loopback or address.is_unspecified:
            return value
        return self._stand_in("address", value)

    def _url(self, match: re.Match[str]) -> str:
        host = match["host"].strip("[]")
        shown = self._known.get(host.lower()) or self._address(host)
        if shown == host and host.lower() not in _OPEN_HOSTS:
            try:
                ipaddress.ip_address(host)
            except ValueError:
                shown = self._stand_in("address", host)
        rest = match["rest"]
        # The path of a webhook is often its password.
        if shown != host and match["scheme"].lower() in ("http", "https") and len(rest) > 1:
            rest = "/…"
        return f"{match['scheme']}://{shown}{match['port'] or ''}{rest}"

    @staticmethod
    def _path(match: re.Match[str]) -> str:
        path = match[0]
        if inside := _PROGRAM.search(path):
            return f"…{inside[0]}"
        return "…\\" + re.split(r"[\\/]+", path.rstrip("\\/"))[-1]

    def __call__(self, text: str) -> str:
        text = _KEY_BLOCK.sub(REMOVED, text)
        for secret in self._secrets:
            text = text.replace(secret, REMOVED)
        text = _ASSIGNED.sub(rf"\1{REMOVED}", text)
        text = _BEARER.sub(rf"\1 {REMOVED}", text)
        text = _PATH.sub(self._path, text)
        text = _SHARE.sub(self._path, text)
        text = _HOME.sub("/home/…", text)
        text = _URL.sub(self._url, text)
        text = _MAIL.sub(lambda m: self._stand_in("mail", m[0]), text)
        if self._names:
            text = self._names.sub(lambda m: self._known[m[0].lower()], text)
        text = _FINGERPRINT.sub(lambda m: self._stand_in("fingerprint", m[0]), text)
        text = _LONG_KEY.sub(REMOVED, text)
        text = _IPV4.sub(lambda m: self._address(m[0]), text)
        return _IPV6.sub(lambda m: self._address(m[0]), text)
