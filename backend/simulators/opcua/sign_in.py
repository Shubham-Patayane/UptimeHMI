"""The user name and password a simulated PLC can ask for."""

import hmac
from typing import Any

from asyncua.crypto.permission_rules import User, UserRole


class OneUser:
    """Lets in only the user the simulated PLC was started with."""

    def __init__(self, name: str, password: str) -> None:
        self._expected = (name, password)

    def get_user(
        self,
        iserver: Any,
        username: str | None = None,
        password: str | bytes | None = None,
        certificate: bytes | None = None,
    ) -> User | None:
        held = password.decode() if isinstance(password, bytes) else password or ""
        given = f"{username}\0{held}".encode()
        if not hmac.compare_digest(given, "\0".join(self._expected).encode()):
            return None
        return User(role=UserRole.User, name=username)
