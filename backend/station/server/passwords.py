"""Check values for passwords, so another PC can recognise a password it never gets to know."""

import base64
import hashlib
import hmac
import secrets

_COST = {"n": 2**14, "r": 8, "p": 1}


def check_value(password: str) -> str:
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, **_COST)
    return ".".join(base64.b64encode(part).decode() for part in (salt, key))


def matches(check: str, password: str) -> bool:
    salt, _, key = check.partition(".")
    try:
        known, seed = base64.b64decode(key, validate=True), base64.b64decode(salt, validate=True)
    except ValueError:
        return False
    if len(known) != 64 or not seed:
        return False
    return hmac.compare_digest(hashlib.scrypt(password.encode(), salt=seed, **_COST), known)


class Verifiers:
    """One check value per password, made once: making one takes time on purpose."""

    def __init__(self) -> None:
        self._held: dict[str, str] = {}

    def of(self, password: str) -> str:
        if password not in self._held:
            self._held[password] = check_value(password)
        return self._held[password]
