"""What a client PC says when its server does not answer or refuses."""

import httpx


class LinkError(Exception):
    """The server could not be reached or refused the request; the message is shown to the operator."""

    def __init__(self, message: str, denied: bool = False) -> None:
        super().__init__(message)
        self.denied = denied


def refuse(response: httpx.Response) -> None:
    """Raise the server's own message when it refused a request."""
    if response.status_code < 400:
        return
    try:
        message = response.json()
    except ValueError:
        message = None
    raise LinkError(
        message if isinstance(message, str) else f"Server error {response.status_code}",
        response.status_code in (401, 403),
    )
