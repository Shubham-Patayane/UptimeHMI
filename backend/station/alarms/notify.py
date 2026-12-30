"""Alarm notifications by SMTP email and webhooks (Teams, Slack or any JSON receiver).

Deliveries run on one worker thread, so a slow mail server never holds up sampling. Outcomes
are queued back and written to the activity log on the station's own thread by `drain`."""

import copy
import queue
import re
import smtplib
import ssl
import threading
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlsplit

import httpx

from station.alarms.rules import SEVERITIES
from station.core import wire
from station.core.wire import InputError, display, has_control, is_integer, text_length, type_of
from station.storage.journal import Journal

SETTINGS_KEY = "notify"
REPEAT_MS = 5 * 60 * 1000
TIMEOUT = 10
SECURITY = ("none", "tls", "starttls")
RECIPIENT_LIMIT = 16
WEBHOOK_LIMIT = 8
_ADDRESS_MARKS = '<> ,;"'
_PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")

DEFAULT_SETTINGS: dict[str, Any] = {
    "minSeverity": "warning",
    "onClear": False,
    "email": {
        "enabled": False,
        "host": "",
        "port": 587,
        "security": "starttls",
        "username": "",
        "from": "",
        "to": [],
        "password": "",
    },
    "webhook": {"enabled": False, "urls": [], "template": ""},
}

type Mailer = Callable[[dict[str, Any], str, str], None]
type Poster = Callable[[str, Any], None]


def _text(value: Any, limit: int, message: str) -> str:
    if not isinstance(value, str) or text_length(value) > limit or has_control(value):
        raise InputError(message)
    return value.strip()


def _is_address(address: str) -> bool:
    if address.count("@") != 1:
        return False
    local, domain = address.split("@", 1)
    if not local or "." not in domain[1:-1]:
        return False
    return not any(ch.isspace() or ch in _ADDRESS_MARKS for ch in address)


def _is_webhook_url(url: str) -> bool:
    if url.startswith("https://"):
        rest = url[8:]
    elif url.startswith("http://"):
        rest = url[7:]
    else:
        return False
    if not rest or rest[0] in "/?#@":
        return False
    return not any(ch.isspace() for ch in url)


def _address(value: Any) -> str:
    address = _text(value, 254, "Enter valid email addresses")
    if not _is_address(address):
        raise InputError("Enter valid email addresses")
    return address


def _flag(value: Any) -> bool:
    if type_of(value) != "boolean":
        raise InputError("Invalid notification setting")
    return value


def parse_settings(value: Any, stored: dict[str, Any]) -> dict[str, Any]:
    """Validate settings from the browser. An omitted SMTP password keeps the stored one."""
    email, webhook = wire.field(value, "email"), wire.field(value, "webhook")
    if not isinstance(email, dict) or not isinstance(webhook, dict):
        raise InputError("Expected email and webhook settings")
    severity = value.get("minSeverity")
    if severity not in SEVERITIES:
        raise InputError("Choose a minimum severity")
    enabled = _flag(email.get("enabled"))
    host = _text(email.get("host"), 253, "Enter an SMTP host name")
    port, security = email.get("port"), email.get("security")
    if not is_integer(port) or not 1 <= port <= 65535 or security not in SECURITY:
        raise InputError("Enter an SMTP port from 1 to 65535 and a security mode")
    sender = email.get("from")
    recipients = email.get("to")
    if not isinstance(recipients, list) or len(recipients) > RECIPIENT_LIMIT:
        raise InputError(f"Use up to {RECIPIENT_LIMIT} email recipients")
    password = stored["email"]["password"]
    if "password" in email:
        password = email["password"]
        if not isinstance(password, str) or text_length(password) > 256:
            raise InputError("SMTP password is too long")
    parsed_email = {
        "enabled": enabled,
        "host": host,
        "port": int(port),
        "security": security,
        "username": _text(email.get("username"), 254, "SMTP user names must be printable"),
        "from": _address(sender) if enabled or sender else "",
        "to": [_address(item) for item in recipients],
        "password": password,
    }
    if enabled and (not host or " " in host or not parsed_email["to"]):
        raise InputError("Email needs an SMTP host, a sender and at least one recipient")
    urls, template = webhook.get("urls"), webhook.get("template")
    if not isinstance(urls, list) or len(urls) > WEBHOOK_LIMIT:
        raise InputError(f"Use up to {WEBHOOK_LIMIT} webhook URLs")
    parsed_urls = [
        _text(url, 2048, "Webhook URLs must start with http:// or https://") for url in urls
    ]
    if any(not _is_webhook_url(url) for url in parsed_urls):
        raise InputError("Webhook URLs must start with http:// or https://")
    template = _text(template, 4096, "Webhook templates are limited to 4096 characters")
    if template:
        try:
            body = wire.loads(template)
        except ValueError:
            body = None
        if not isinstance(body, dict | list):
            raise InputError("Webhook template must be a JSON object or array")
    hooks_on = _flag(webhook.get("enabled"))
    if hooks_on and not parsed_urls:
        raise InputError("Add at least one webhook URL")
    return {
        "minSeverity": severity,
        "onClear": _flag(value.get("onClear")),
        "email": parsed_email,
        "webhook": {"enabled": hooks_on, "urls": parsed_urls, "template": template},
    }


def public(settings: dict[str, Any]) -> dict[str, Any]:
    """What a browser may see: the password is reduced to whether one is stored."""
    email = {key: item for key, item in settings["email"].items() if key != "password"}
    return {**settings, "email": {**email, "passwordSet": bool(settings["email"]["password"])}}


def render(template: str, fields: dict[str, str]) -> Any:
    """Fill `{{name}}` placeholders inside the template's strings; JSON encoding escapes each value."""
    if not template:
        return {"text": fields["text"]}

    def fill(node: Any) -> Any:
        if isinstance(node, str):
            return _PLACEHOLDER.sub(lambda match: fields.get(match[1], match[0]), node)
        if isinstance(node, list):
            return [fill(item) for item in node]
        if isinstance(node, dict):
            return {key: fill(item) for key, item in node.items()}
        return node

    return fill(wire.loads(template))


def send_mail(email: dict[str, Any], subject: str, text: str) -> None:
    message = EmailMessage()
    message["Subject"], message["From"], message["To"] = (
        subject,
        email["from"],
        ", ".join(email["to"]),
    )
    message.set_content(text)
    context = ssl.create_default_context()
    client = (
        smtplib.SMTP_SSL(email["host"], email["port"], timeout=TIMEOUT, context=context)
        if email["security"] == "tls"
        else smtplib.SMTP(email["host"], email["port"], timeout=TIMEOUT)
    )
    with client:
        if email["security"] == "starttls":
            client.starttls(context=context)
        if email["username"]:
            client.login(email["username"], email["password"])
        client.send_message(message)


def post_webhook(url: str, payload: Any) -> None:
    httpx.post(url, json=payload, timeout=TIMEOUT).raise_for_status()


def _host(url: str) -> str:
    # Teams and Slack embed their secret in the path; the log shows only the host.
    return urlsplit(url).hostname or "webhook"


def _failure(error: Exception) -> str:
    if isinstance(error, httpx.HTTPStatusError):
        return f"HTTP {error.response.status_code}"
    return (str(error) or type(error).__name__)[:120]


class Notifier:
    def __init__(
        self,
        journal: Journal,
        project_name: Callable[[], str],
        clock: Callable[[], int] | None = None,
        mail: Mailer = send_mail,
        post: Poster = post_webhook,
    ) -> None:
        self._journal = journal
        self._project_name = project_name
        self._clock = clock or (lambda: wire.now())
        self.mail, self.post = mail, post
        self._jobs: queue.SimpleQueue[tuple[dict[str, Any], dict[str, str]]] = queue.SimpleQueue()
        self._outcomes: deque[tuple[str, str]] = deque()
        self._last: dict[tuple[str, str], int] = {}
        self._worker: threading.Thread | None = None

    def settings(self) -> dict[str, Any]:
        stored = self._journal.read(SETTINGS_KEY)
        if not isinstance(stored, dict):
            return copy.deepcopy(DEFAULT_SETTINGS)
        return {
            **DEFAULT_SETTINGS,
            **stored,
            "email": {**DEFAULT_SETTINGS["email"], **stored.get("email", {})},
            "webhook": {**DEFAULT_SETTINGS["webhook"], **stored.get("webhook", {})},
        }

    def save(self, value: Any, actor: str) -> dict[str, Any]:
        previous = self.settings()
        settings = parse_settings(value, previous)
        email, hooks = settings["email"], settings["webhook"]
        detail = (
            f"email {'on' if email['enabled'] else 'off'} · {len(email['to'])} recipients · "
            f"webhooks {'on' if hooks['enabled'] else 'off'} · {len(hooks['urls'])} URLs · "
            f"minimum {settings['minSeverity']}{' · on clear' if settings['onClear'] else ''}"
        )
        if email["password"] != previous["email"]["password"]:
            detail += " · SMTP password changed"
        self._journal.save(SETTINGS_KEY, settings)
        self._journal.log(actor, "Changed notification settings", detail)
        return public(settings)

    def alarm(self, item: dict[str, Any]) -> None:
        """Journal callback for a committed raise or clear. Filters, rate-limits and queues; never blocks."""
        rule, event = item["rule"], item["event"]
        if not rule.get("notify"):
            return
        settings = self.settings()
        if (
            not (settings["email"]["enabled"] or settings["webhook"]["enabled"])
            or SEVERITIES.index(rule["severity"]) < SEVERITIES.index(settings["minSeverity"])
            or (event == "clear" and not settings["onClear"])
        ):
            return
        key = (rule["id"], event)
        if key in self._last and item["at"] - self._last[key] < REPEAT_MS:
            return
        self._last[key] = item["at"]
        self._jobs.put((settings, self._fields(item)))
        if self._worker is None:
            self._worker = threading.Thread(target=self._run, name="uptimehmi-notify", daemon=True)
            self._worker.start()

    def _fields(self, item: dict[str, Any]) -> dict[str, str]:
        rule, project = item["rule"], self._project_name()
        event = "raised" if item["event"] == "raise" else "cleared"
        value = "unavailable" if item["value"] is None else display(item["value"])
        return {
            "event": event,
            "label": rule["label"],
            "severity": rule["severity"],
            "rule": rule["id"],
            "tag": rule["tag"],
            "value": value,
            "project": project,
            "id": str(item["id"]),
            "at": datetime.fromtimestamp(item["at"] / 1000, UTC).isoformat(timespec="seconds"),
            "text": f"{project} · {rule['severity'].upper()} alarm {event}: {rule['label']} ({rule['tag']} = {value})",
        }

    def _run(self) -> None:
        while True:
            settings, fields = self._jobs.get()
            subject = f"{fields['label']} ({fields['rule']}) · {fields['event']}"
            for target, error in self.deliver(settings, fields):
                action = "Alarm notification failed" if error else "Alarm notification sent"
                self._outcomes.append(
                    (action, f"{subject} · {target}" + (f" · {error}" if error else ""))
                )

    def deliver(
        self, settings: dict[str, Any], fields: dict[str, str]
    ) -> list[tuple[str, str | None]]:
        """Send to every enabled channel; returns each target with its error, or None when delivered."""
        results: list[tuple[str, str | None]] = []
        email = settings["email"]
        if email["enabled"]:
            target = f"email to {', '.join(email['to'])}"
            try:
                self.mail(email, f"[UptimeHMI] {fields['text']}", fields["text"])
                results.append((target, None))
            except Exception as error:
                results.append((target, _failure(error)))
        hooks = settings["webhook"]
        if hooks["enabled"]:
            payload = render(hooks["template"], fields)
            for url in hooks["urls"]:
                try:
                    self.post(url, payload)
                    results.append((f"webhook {_host(url)}", None))
                except Exception as error:
                    results.append((f"webhook {_host(url)}", _failure(error)))
        return results

    def test_fields(self, actor: str) -> dict[str, str]:
        project, at = self._project_name(), self._clock()
        return {
            "event": "test",
            "label": "Test notification",
            "severity": "info",
            "rule": "test",
            "tag": "",
            "value": "",
            "project": project,
            "id": "0",
            "at": datetime.fromtimestamp(at / 1000, UTC).isoformat(timespec="seconds"),
            "text": f"{project} · Test notification sent by {actor}",
        }

    def drain(self) -> None:
        """Write queued delivery outcomes to the activity log; call from the station's thread."""
        while self._outcomes:
            action, detail = self._outcomes.popleft()
            self._journal.log("Server", action, detail)
